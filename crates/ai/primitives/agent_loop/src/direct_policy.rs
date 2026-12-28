//! Which people's AI calls run only on the direct provider.
//!
//! A person who reads Google mail in the app can have it in any prompt: a
//! chat, a summary, the memory. With [`GoogleMailDirectAi`] on, every model
//! call made for them goes straight to one provider
//! ([`crate::model::direct`]), whichever model was asked for, and fails rather
//! than going anywhere else. The host says who they are by installing a
//! [`DirectAiPolicy`]; whatever can't be told counts as one of them.

use std::sync::{Arc, OnceLock};
use std::time::Duration;

use ai_usage_core::{SYSTEM_USER_ID, UsageContext};
use rox_env_var::maybe_env_var;
use rox_user_id::user_id::RoxUserIdStr;
use tracing::Instrument as _;

#[cfg(test)]
mod test;

maybe_env_var! {
    /// `true` keeps the AI calls of people with Google mail on the direct
    /// provider. Off when unset.
    struct GoogleMailDirectAi;
}

/// How long one lookup may hold a model call.
const LOOKUP_TIMEOUT: Duration = Duration::from_secs(5);

static POLICY: OnceLock<Arc<dyn DirectAiPolicy>> = OnceLock::new();

/// Tells whose AI calls must run on the direct provider.
// Object-safe (`async_trait`): one is installed for the process as a trait object.
#[async_trait::async_trait]
pub trait DirectAiPolicy: Send + Sync {
    /// Whether the call `usage` describes must run on the direct provider.
    async fn requires_direct(&self, usage: &UsageContext) -> anyhow::Result<bool>;
}

/// A lookup by user, for hosts that need no more.
#[async_trait::async_trait]
impl<F, Answer> DirectAiPolicy for F
where
    F: Fn(RoxUserIdStr<'static>) -> Answer + Send + Sync,
    Answer: Future<Output = anyhow::Result<bool>> + Send,
{
    async fn requires_direct(&self, usage: &UsageContext) -> anyhow::Result<bool> {
        self(usage.user.clone()).await
    }
}

/// Install the process's policy, once at startup. Later calls change nothing.
pub fn install_direct_ai_policy(policy: Arc<dyn DirectAiPolicy>) {
    if POLICY.set(policy).is_err() {
        tracing::warn!("a direct AI policy is already installed");
    }
}

/// Whether this call must run on the direct provider.
pub(crate) async fn requires_direct(usage: &UsageContext) -> bool {
    static ON: OnceLock<bool> = OnceLock::new();
    let on = *ON.get_or_init(|| GoogleMailDirectAi::new().is_some_and(|value| is_on(&value)));
    on && decide(POLICY.get().map(Arc::as_ref), usage).await
}

/// Anything but an explicit "off" is on: a mistyped value must not send mail
/// elsewhere.
fn is_on(value: &str) -> bool {
    !matches!(
        value.trim().to_ascii_lowercase().as_str(),
        "" | "false" | "0" | "off"
    )
}

async fn decide(policy: Option<&dyn DirectAiPolicy>, usage: &UsageContext) -> bool {
    // The agent's own key: its owner chose that provider and pays it.
    if usage.agent_api_key_id.is_some() {
        return false;
    }
    // Background work names nobody, so whose data it reads is unknown.
    if usage.user == *SYSTEM_USER_ID {
        return true;
    }
    let Some(policy) = policy else {
        tracing::error!("no direct AI policy is installed; using the direct provider");
        return true;
    };
    let span = tracing::info_span!(
        "agent_loop.direct_ai_policy",
        ai.direct = tracing::field::Empty
    );
    let recorded = span.clone();
    async move {
        let direct = match tokio::time::timeout(LOOKUP_TIMEOUT, policy.requires_direct(usage)).await
        {
            Ok(Ok(direct)) => direct,
            Ok(Err(error)) => {
                tracing::error!(error = ?error, "direct AI lookup failed; using the direct provider");
                true
            }
            Err(_) => {
                tracing::error!("direct AI lookup timed out; using the direct provider");
                true
            }
        };
        recorded.record("ai.direct", direct);
        direct
    }
    .instrument(span)
    .await
}
