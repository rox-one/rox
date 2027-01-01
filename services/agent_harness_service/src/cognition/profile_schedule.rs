//! Composition of the daily read that fills people's living profiles: their
//! traces from the database and their mailboxes, and the model that reads them.

use std::sync::Arc;

use agent_loop::structured_output::DynamicSchema;
use ai_usage_core::{AiFeature, UsageContext, UsageRecorder};
use chrono::{DateTime, Utc};
use email_service_rpc::RecentMail;
use email_service_rpc::api::{
    InboxWindow, RecentInboxMessage, RecentInboxMessagesResponse, RecentMailFolder, RecentRead,
};
use feature_flags_core::ServiceFeatureFlags;
use person_profile_core::models::Source;
use person_profile_core::reading::ProfileReadingService;
use person_profile_core::reading::models::{Claim, Trace};
use person_profile_core::reading::ports::{ProfileReader, Traces};
use person_profile_outbound::{pg_profile_readings::PgProfileReadings, pg_traces::PgTraces};
use rox_user_id::user_id::RoxUserIdStr;
use scheduled_action_core::{lambda, models::Schedule};
use tokio_util::{sync::CancellationToken, task::TaskTracker};

use super::memory_schedule::paused;
use crate::private_budget::{PrivateBudget, Share, estimated};

#[cfg(test)]
mod test;

/// Served by the provider of private calls, and cheap: one call a day for each
/// person.
const MODEL: &str = "groq/openai/gpt-oss-120b";
/// The most sent messages one read takes, each with its text.
const MAX_SENT: u16 = 100;
/// How much of each message is read.
const SNIPPET_CHARS: u16 = 300;
/// The most tokens of an answer, with the thinking before it. The provider
/// counts all of them, used or not, when it decides whether a request fits.
const ANSWER_TOKENS: u64 = 3_000;
/// How long a read waits for its turn with the model. It leaves the call time
/// before the whole read is given up.
const PATIENCE: std::time::Duration = std::time::Duration::from_secs(2 * 60);

/// Look for due profiles every five minutes. A profile exists only for a
/// person who switched it on. The kill switch of memory, read from `flags`
/// before each profile, stops this too. The model is shared with bots' looks
/// around through `budget`.
pub fn start<Mail, F>(
    db: sqlx::PgPool,
    mail: Mail,
    recorder: Arc<dyn UsageRecorder>,
    budget: Arc<dyn PrivateBudget>,
    flags: Option<F>,
    tracker: &TaskTracker,
    stop: CancellationToken,
) -> anyhow::Result<()>
where
    Mail: RecentMail + Send + Sync + 'static,
    Mail::Error: std::error::Error + Send + Sync + 'static,
    F: ServiceFeatureFlags + 'static,
{
    let service = Arc::new(ProfileReadingService::new(
        PgProfileReadings::new(db.clone()),
        ProfileTraces {
            stored: PgTraces::new(db),
            mail,
        },
        RouterProfileReader { recorder, budget },
    ));
    let flags = flags.map(Arc::new);
    let cron = Schedule::from_cron("0 */5 * * * *".to_owned())?;
    lambda::spawn("person_profile.read", cron, tracker, stop, move || {
        let service = service.clone();
        let flags = flags.clone();
        async move {
            service
                .read_due(|| paused(flags.as_deref()))
                .await
                .map_err(Into::into)
        }
    });

    Ok(())
}

/// A source that did not answer.
#[derive(Debug, thiserror::Error)]
pub(crate) enum TracesError<Mail> {
    /// The database.
    #[error(transparent)]
    Stored(#[from] sqlx::Error),
    /// The mail service.
    #[error("the mail service did not answer")]
    Mail(#[source] Mail),
    /// None of the person's mailboxes could be read.
    #[error("no mailbox could be read")]
    Mailboxes,
}

/// What a person did: sent mail straight from their mailboxes, all else from
/// the database.
struct ProfileTraces<Stored, Mail> {
    stored: Stored,
    mail: Mail,
}

impl<Stored, Mail> Traces for ProfileTraces<Stored, Mail>
where
    Stored: Traces<Err = sqlx::Error>,
    Mail: RecentMail + Send + Sync + 'static,
    Mail::Error: std::error::Error + Send + Sync + 'static,
{
    type Err = TracesError<Mail::Error>;

    async fn traces(
        &self,
        claim: &Claim,
        source: Source,
        since: DateTime<Utc>,
        until: DateTime<Utc>,
    ) -> Result<Vec<Trace>, Self::Err> {
        if source != Source::Mail {
            return Ok(self.stored.traces(claim, source, since, until).await?);
        }
        let days = (until - since).num_days().saturating_add(1);
        let read = RecentRead::Window(InboxWindow {
            folder: RecentMailFolder::Sent,
            days: u16::try_from(days).unwrap_or(u16::MAX),
            limit: MAX_SENT,
            texts: MAX_SENT,
            snippet_chars: SNIPPET_CHARS,
        });
        let response = self.mail.recent_messages(claim.user_id.clone(), read);

        sent(response.await.map_err(TracesError::Mail)?, since, until).ok_or(TracesError::Mailboxes)
    }
}

/// The sent messages of the window, or `None` when no mailbox answered. A
/// mailbox that fails beside one that works is not waited for: it may be
/// disconnected for good.
fn sent(
    response: RecentInboxMessagesResponse,
    since: DateTime<Utc>,
    until: DateTime<Utc>,
) -> Option<Vec<Trace>> {
    if response.messages.is_empty() && !response.unreadable_mailboxes.is_empty() {
        return None;
    }

    Some(
        response
            .messages
            .into_iter()
            .filter_map(|message| sent_trace(message, since, until))
            .collect(),
    )
}

fn sent_trace(
    message: RecentInboxMessage,
    since: DateTime<Utc>,
    until: DateTime<Utc>,
) -> Option<Trace> {
    let at = message.received_at?;
    if at < since || at >= until {
        return None;
    }
    let words = [message.subject, message.snippet];
    let words: Vec<String> = words.into_iter().flatten().collect();

    Some(Trace {
        source: Source::Mail,
        at,
        text: words.join(": "),
        detail: format!("sent mail to {} addresses", message.to.len()),
    })
}

/// The reading call failed. Its cause can quote the person, so the call's own
/// spans say what went wrong and this does not.
#[derive(Debug, thiserror::Error)]
#[error("the model did not read the profile")]
struct ModelCallFailed;

/// The provider that may not train on what it is sent, metered as the person's
/// memory. No other model stands in for it: without it the read fails, and the
/// schedule tries again later.
struct RouterProfileReader {
    recorder: Arc<dyn UsageRecorder>,
    budget: Arc<dyn PrivateBudget>,
}

impl ProfileReader for RouterProfileReader {
    type Err = ModelCallFailed;

    async fn read(
        &self,
        user_id: &RoxUserIdStr<'static>,
        system: String,
        input: String,
        schema: serde_json::Value,
    ) -> Result<serde_json::Value, Self::Err> {
        // The schema is sent in words, with the instructions.
        let question = [&system, &input, &schema.to_string()];
        let question: u64 = question.iter().map(|text| estimated(text)).sum();
        let tokens = question + ANSWER_TOKENS;
        let taken = self.budget.take(Share::Profiles, tokens, PATIENCE).await;
        if !taken.unwrap_or(false) {
            tracing::warn!("the model has no room for a profile now");
            return Err(ModelCallFailed);
        }
        let read = agent_loop::structured_output::private_structured_completion(
            MODEL,
            &system,
            vec![agent_loop::Message::user(input)],
            DynamicSchema {
                schema,
                name: "profile_reading".to_owned(),
                description: None,
            },
            ANSWER_TOKENS,
            self.recorder.as_ref(),
            UsageContext::new(AiFeature::Memory, user_id.clone()),
        );

        // A whole day of someone's life goes in: no trace may show it.
        genai_telemetry::withhold_content(read)
            .await
            .map_err(|_| ModelCallFailed)
    }
}
