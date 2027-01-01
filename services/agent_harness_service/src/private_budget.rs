//! What background work may ask of the provider of private calls.
//!
//! Bots' looks around and the living profiles run on one model of one
//! provider, whose limits hold for the whole account. Everything that spends
//! them counts here first, in Redis, so that processes queue for the minute
//! instead of failing, and neither work uses up the other's day.

use std::time::Duration;

use anyhow::{Result, anyhow};
use rate_limit_core::{RateBudgetPort, RateLimitConfig, RateLimitKey};

#[cfg(test)]
mod test;

/// The provider's limit for the model in a minute, in tokens, on the plan an
/// account starts with (<https://console.groq.com/docs/rate-limits>). Raise it
/// here together with the plan.
pub(crate) const MINUTE_TOKENS: u64 = 8_000;
/// The same in a day.
const DAY_TOKENS: u64 = 200_000;
/// The least one request counts for. The provider also allows only 100
/// requests a day, and this many tokens times those are its day.
const LEAST: u64 = DAY_TOKENS / 100;

const MINUTE: Duration = Duration::from_secs(60);
const DAY: Duration = Duration::from_secs(24 * 60 * 60);

/// Whose work a request is.
#[derive(Debug, Clone, Copy, PartialEq, Eq, strum::AsRefStr)]
#[strum(serialize_all = "snake_case")]
pub(crate) enum Share {
    /// Bots that look around.
    Looks,
    /// Living profiles that fill themselves.
    Profiles,
}

impl Share {
    /// What all of this work together may use in a day.
    const fn day_tokens(self) -> u64 {
        match self {
            Self::Looks => DAY_TOKENS / 10 * 6,
            Self::Profiles => DAY_TOKENS / 10 * 4,
        }
    }

    fn day(self) -> (RateLimitKey, RateLimitConfig) {
        let key = RateLimitKey::builder(&"private-model-day")
            .append(&self.as_ref())
            .finish();
        (key, RateLimitConfig::new(self.day_tokens(), DAY))
    }
}

/// Counts what private background work spends. Its futures are boxed because it
/// is shared as `dyn`.
#[async_trait::async_trait]
pub(crate) trait PrivateBudget: Send + Sync + 'static {
    /// Whether `share` has `tokens` left today. Nothing is taken.
    async fn has_room(&self, share: Share, tokens: u64) -> Result<bool>;

    /// Take `tokens` for one request, waiting at most `patience` for the
    /// minute to have room. `false` when there was none, or none today.
    async fn take(&self, share: Share, tokens: u64, patience: Duration) -> Result<bool>;
}

/// The budget every process counts in `redis`.
pub(crate) fn over(redis: redis::Client) -> std::sync::Arc<dyn PrivateBudget> {
    let limiter = rate_limit_outbound::redis::RedisRateLimitAdapter { redis };
    std::sync::Arc::new(SharedBudget(limiter))
}

/// [`PrivateBudget`] over the shared rate limiter.
pub(crate) struct SharedBudget<Budget>(pub(crate) Budget);

impl<Budget: RateBudgetPort> SharedBudget<Budget> {
    /// Add `tokens` to a window, or say how long it still lasts.
    async fn spend(
        &self,
        (key, config): (RateLimitKey, RateLimitConfig),
        tokens: u64,
    ) -> Result<Result<u64, Duration>> {
        let spent = self.0.spend(key, config, tokens).await;
        let spent = spent.map_err(|error| anyhow!("the limiter did not answer: {error}"))?;
        Ok(spent.map_err(|exceeded| exceeded.retry_after))
    }
}

#[async_trait::async_trait]
impl<Budget: RateBudgetPort> PrivateBudget for SharedBudget<Budget> {
    async fn has_room(&self, share: Share, tokens: u64) -> Result<bool> {
        let spent = self.spend(share.day(), 0).await?;
        Ok(spent.is_ok_and(|spent| spent.saturating_add(tokens) <= share.day_tokens()))
    }

    #[tracing::instrument(
        name = "private_budget.take",
        skip(self, patience),
        fields(share = share.as_ref(), waited_ms = tracing::field::Empty, taken = tracing::field::Empty),
        err
    )]
    async fn take(&self, share: Share, tokens: u64, patience: Duration) -> Result<bool> {
        // One that is larger than the whole minute waits for an empty one, and
        // the provider says whether it takes it.
        let tokens = tokens.clamp(LEAST, MINUTE_TOKENS);
        let started = tokio::time::Instant::now();
        let taken = loop {
            if !self.has_room(share, tokens).await? {
                break false;
            }
            let minute = (
                RateLimitKey::builder(&"private-model-minute").finish(),
                RateLimitConfig::new(MINUTE_TOKENS, MINUTE),
            );
            match self.spend(minute, tokens).await? {
                // Others may have taken the rest of the day meanwhile.
                Ok(_) => break self.spend(share.day(), tokens).await?.is_ok(),
                Err(wait) => {
                    let wait = wait.max(Duration::from_secs(1));
                    if started.elapsed() + wait > patience {
                        break false;
                    }
                    tokio::time::sleep(wait).await;
                }
            }
        };
        let span = tracing::Span::current();
        let waited = u64::try_from(started.elapsed().as_millis()).unwrap_or(u64::MAX);
        span.record("waited_ms", waited);
        span.record("taken", taken);
        Ok(taken)
    }
}

/// Thousandths of a token `letter` takes, a little more than the model's own
/// tokenizer counts in English and Russian mail.
const fn weight(letter: char) -> u64 {
    match letter {
        'a'..='z' | 'A'..='Z' | ' ' => 250,
        '\0'..='\x7f' => 650,
        // Chinese, Japanese and Korean.
        '\u{2e80}'..='\u{ffff}' => 1_000,
        // Pictures.
        '\u{10000}'.. => 2_000,
        _ => 380,
    }
}

/// About how many tokens `text` is.
pub(crate) fn estimated(text: &str) -> u64 {
    text.chars().map(weight).sum::<u64>().div_ceil(1_000)
}

/// The beginning of `text` that is about `tokens` long.
pub(crate) fn cut(text: &str, tokens: u64) -> &str {
    let mut left = tokens.saturating_mul(1_000);
    for (at, letter) in text.char_indices() {
        match left.checked_sub(weight(letter)) {
            Some(rest) => left = rest,
            None => return &text[..at],
        }
    }
    text
}
