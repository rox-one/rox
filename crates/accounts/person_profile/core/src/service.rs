//! Living profile service implementation.

#[cfg(test)]
mod test;

use chrono::Utc;
use rox_user_id::user_id::RoxUserIdStr;
use uuid::Uuid;

use crate::models::{
    ACCURACY_WINDOW, Briefing, Explanation, Fact, FactDetail, Facts, MAX_ANSWER_KEY_BYTES,
    MAX_TEXT_CHARS, PersonProfileError, ProfileState, Source, Start, Topic,
};
use crate::ports::{PersonProfileRepo, PersonProfileService, TellOutcome, Told};
use crate::progress;

/// The longest language tag, in bytes (BCP 47 recommends room for 35).
const MAX_LANGUAGE_BYTES: usize = 35;

/// Concrete profile service backed by a [PersonProfileRepo].
#[derive(Debug, Clone)]
pub struct PersonProfileServiceImpl<R> {
    repo: R,
}

fn internal(error: impl std::error::Error + Send + Sync + 'static) -> PersonProfileError {
    PersonProfileError::Internal(rootcause::Report::new(error).into_dynamic())
}

fn found(found: bool) -> Result<(), PersonProfileError> {
    if found {
        Ok(())
    } else {
        Err(PersonProfileError::NotFound)
    }
}

/// The text as one trimmed line within the limit.
fn sentence(text: &str) -> Result<String, PersonProfileError> {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.is_empty() {
        return Err(PersonProfileError::Invalid("the text is empty"));
    }
    if text.chars().count() > MAX_TEXT_CHARS {
        return Err(PersonProfileError::Invalid("the text is too long"));
    }

    Ok(text)
}

fn validate(mut start: Start) -> Result<Start, PersonProfileError> {
    if start.time_zone.parse::<chrono_tz::Tz>().is_err() {
        return Err(PersonProfileError::Invalid("the time zone is not known"));
    }

    let language = &start.language;
    let is_tag = !language.is_empty()
        && language.len() <= MAX_LANGUAGE_BYTES
        && language
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-');
    if !is_tag {
        return Err(PersonProfileError::Invalid("the language is not a tag"));
    }

    // What the person says needs no permission of its own.
    start.sources.retain(|source| *source != Source::Person);
    start.sources.sort_unstable();
    start.sources.dedup();

    Ok(start)
}

impl<R: PersonProfileRepo> PersonProfileServiceImpl<R> {
    /// Create a profile service backed by the provided repository.
    pub fn new(repo: R) -> Self {
        Self { repo }
    }

    /// The facts as they stand now.
    async fn current_facts(&self, user_id: &RoxUserIdStr<'_>) -> Result<Facts, PersonProfileError> {
        let now = Utc::now();
        let stored = self.repo.facts(user_id).await.map_err(internal)?;

        Ok(Facts {
            facts: stored.facts.into_iter().map(|fact| fact.at(now)).collect(),
            ..stored
        })
    }
}

impl<R: PersonProfileRepo> PersonProfileService for PersonProfileServiceImpl<R> {
    #[tracing::instrument(err, skip_all, fields(
        facts = tracing::field::Empty,
        predictions = tracing::field::Empty,
    ))]
    async fn state(&self, user_id: &RoxUserIdStr<'_>) -> Result<ProfileState, PersonProfileError> {
        let Some(settings) = self.repo.settings(user_id).await.map_err(internal)? else {
            return Ok(ProfileState::default());
        };
        let now = Utc::now();
        let (facts, predictions) = tokio::try_join!(self.current_facts(user_id), async {
            self.repo
                .predictions(user_id, now - ACCURACY_WINDOW)
                .await
                .map_err(internal)
        })?;
        let span = tracing::Span::current();
        span.record("facts", facts.facts.len());
        span.record("predictions", predictions.len());

        Ok(ProfileState {
            profile: Some(progress::overview(settings, &facts, predictions, now)),
        })
    }

    #[tracing::instrument(skip_all, fields(sources = start.sources.len()))]
    async fn start(
        &self,
        user_id: &RoxUserIdStr<'_>,
        start: Start,
    ) -> Result<ProfileState, PersonProfileError> {
        let start = validate(start)?;
        self.repo.start(user_id, &start).await.map_err(internal)?;

        self.state(user_id).await
    }

    #[tracing::instrument(err, skip_all)]
    async fn stop(&self, user_id: &RoxUserIdStr<'_>) -> Result<(), PersonProfileError> {
        self.repo.stop(user_id).await.map_err(internal)
    }

    #[tracing::instrument(err, skip_all)]
    async fn facts(&self, user_id: &RoxUserIdStr<'_>) -> Result<Facts, PersonProfileError> {
        self.current_facts(user_id).await
    }

    #[tracing::instrument(skip_all, fields(%fact_id))]
    async fn fact(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
    ) -> Result<FactDetail, PersonProfileError> {
        let detail = self
            .repo
            .fact(user_id, fact_id)
            .await
            .map_err(internal)?
            .ok_or(PersonProfileError::NotFound)?;

        Ok(FactDetail {
            fact: Fact::at(detail.fact, Utc::now()),
            ..detail
        })
    }

    #[tracing::instrument(skip_all, fields(%fact_id, rewritten = text.is_some()))]
    async fn confirm(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
        text: Option<String>,
    ) -> Result<FactDetail, PersonProfileError> {
        let text = text.as_deref().map(sentence).transpose()?;
        let confirmed = self
            .repo
            .confirm(user_id, fact_id, text.as_deref())
            .await
            .map_err(internal)?;
        found(confirmed)?;

        self.fact(user_id, fact_id).await
    }

    #[tracing::instrument(skip_all, fields(%topic))]
    async fn tell(
        &self,
        user_id: &RoxUserIdStr<'_>,
        topic: Topic,
        text: String,
        key: String,
    ) -> Result<(), PersonProfileError> {
        if key.is_empty() || key.len() > MAX_ANSWER_KEY_BYTES {
            return Err(PersonProfileError::Invalid("the answer's key is not valid"));
        }
        let told = Told {
            id: Uuid::now_v7(),
            topic,
            text: sentence(&text)?,
            key,
        };

        match self.repo.tell(user_id, &told).await.map_err(internal)? {
            TellOutcome::Stored => Ok(()),
            TellOutcome::Off => Err(PersonProfileError::NotFound),
            TellOutcome::Full => Err(PersonProfileError::Full),
        }
    }

    #[tracing::instrument(skip_all, fields(%fact_id))]
    async fn forget(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
    ) -> Result<(), PersonProfileError> {
        found(self.repo.forget(user_id, fact_id).await.map_err(internal)?)
    }

    #[tracing::instrument(skip_all, fields(%fact_id))]
    async fn erase_forgotten(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
    ) -> Result<(), PersonProfileError> {
        let erased = self.repo.erase_forgotten(user_id, fact_id).await;
        found(erased.map_err(internal)?)
    }

    #[tracing::instrument(skip_all, fields(%topic, closed))]
    async fn set_topic_closed(
        &self,
        user_id: &RoxUserIdStr<'_>,
        topic: Topic,
        closed: bool,
    ) -> Result<(), PersonProfileError> {
        let changed = self.repo.set_topic_closed(user_id, topic, closed).await;
        found(changed.map_err(internal)?)
    }

    #[tracing::instrument(skip_all, fields(%prediction_id, explanation = explanation.as_ref()))]
    async fn explain(
        &self,
        user_id: &RoxUserIdStr<'_>,
        prediction_id: Uuid,
        explanation: Explanation,
    ) -> Result<(), PersonProfileError> {
        let explained = self.repo.explain(user_id, prediction_id, explanation).await;
        found(explained.map_err(internal)?)
    }

    #[tracing::instrument(err, skip_all)]
    async fn briefing(&self, user_id: &RoxUserIdStr<'_>) -> Result<Briefing, PersonProfileError> {
        let settings = self.repo.settings(user_id).await.map_err(internal)?;
        if settings.is_none() {
            return Ok(Briefing::default());
        }
        let facts = self.current_facts(user_id).await?;

        Ok(Briefing {
            gaps: progress::gaps(&facts),
            facts: facts.facts,
        })
    }
}
