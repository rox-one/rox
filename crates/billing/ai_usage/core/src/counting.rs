//! Shared policy for user quota admission and prospective usage counting.

use rox_user_id::user_id::RoxUserIdStr;

use super::ports::{AiFeature, CompletionUsage, SYSTEM_USER_ID, UsageAmount};

#[cfg(test)]
mod test;

/// Whether new user AI work is subject to quota admission and usage counting.
/// This policy does not enable financial settlement or payment collection.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum AiUsageEnforcement {
    /// Skip quota admission and do not count new usage toward allowances.
    #[default]
    Disabled,
    /// Check quota and count billable, user-owned work.
    Enabled,
}

// Deserialize the startup policy as the same strict boolean. Reading
// environment values remains in the facade startup configuration.
impl<'de> serde::Deserialize<'de> for AiUsageEnforcement {
    fn deserialize<D: serde::Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let enabled = bool::deserialize(deserializer)?;
        Ok(if enabled {
            Self::Enabled
        } else {
            Self::Disabled
        })
    }
}

impl AiUsageEnforcement {
    /// Whether quota enforcement is enabled.
    pub const fn is_enabled(self) -> bool {
        matches!(self, Self::Enabled)
    }

    /// Whether this work requires quota admission and counts toward user usage.
    /// Callers must supply the trusted originating user and server-selected feature;
    /// the system identity is only for work with no originating end-user.
    pub fn should_count(self, user: &RoxUserIdStr<'_>, feature: AiFeature) -> bool {
        self.is_enabled() && is_billable_feature(feature) && user != &*SYSTEM_USER_ID
    }
}

/// How much AI, in USD at model prices, is free in one free routine run
/// (`scheduled_action_run.free_ai`). The call that reaches it is still free
/// whole; the run's later calls use its owner's allowance.
pub const FREE_RUN_AI_USD: f64 = 1.0;

/// What a call of a model without a price counts for toward
/// [`FREE_RUN_AI_USD`], in USD per million prompt and output tokens. Without
/// it such a call costs nothing on record and a run of such a model never
/// ends. The rates are the published ones of Rox Cyber
/// (`apps/docs/developers/api.mdx`), the only Rox model sold by use. They
/// weigh a run only: `ai_usage` still records the call as unpriced.
const UNPRICED_PROMPT_USD: f64 = 0.60;
const UNPRICED_OUTPUT_USD: f64 = 1.20;

/// What `usage` takes from the free AI of the routine run that made it, in
/// USD, or `None` for a call that takes nothing: one nobody is billed for, or
/// one an agent's own key paid for. Whether enforcement is on has no say, as
/// the bound on a run protects who pays for the model, not an allowance.
pub fn free_run_spend(usage: &CompletionUsage) -> Option<f64> {
    if usage.agent_api_key_id.is_some()
        || !AiUsageEnforcement::Enabled.should_count(&usage.user, usage.feature)
    {
        return None;
    }
    if let Some(price) = usage.cost.price {
        return Some(f64::from(price.total));
    }
    Some(match usage.cost.amount {
        UsageAmount::Tokens {
            input,
            output,
            cache_read,
            cache_write,
        } => {
            // Whether an unknown model discounts cached input is unknown too.
            let prompt = input.saturating_add(cache_read).saturating_add(cache_write);
            (prompt as f64 * UNPRICED_PROMPT_USD + output as f64 * UNPRICED_OUTPUT_USD) / 1e6
        }
        // Sold by the minute or by the vendor's credit: tokens say nothing.
        UsageAmount::Audio { .. } | UsageAmount::ProviderCredits { .. } => 0.0,
    })
}

/// Features whose provider costs are recorded but never consume allowances,
/// prepaid credits, or overage. Dictation is the Whispr transcription feature;
/// chat rename is the automatic title given to a new chat or agent session; agent
/// mode choice is the Auto composer routing a prompt to Chat or Code; agent
/// activity summary is the live status line over a running session's tool calls; email
/// focus classifies incoming mail in the background; a non-billable agent
/// session is background work its opener chose not to bill; a routine code
/// upgrade rewrites a routine for a newer SDK, which the user did not ask for;
/// a free-model reply draft is written by the model every plan gets; a bot's
/// background work has a daily limit of its own; message translation is a
/// display aid Rox pays for.
pub const NON_BILLABLE_AI_FEATURES: [AiFeature; 13] = [
    AiFeature::Memory,
    AiFeature::AiProjection,
    AiFeature::CallSummary,
    AiFeature::Dictation,
    AiFeature::ChatRename,
    AiFeature::AgentModeChoice,
    AiFeature::AgentActivitySummary,
    AiFeature::EmailFocus,
    AiFeature::NonBillableAgentSession,
    AiFeature::RoutineCodeUpgrade,
    AiFeature::EmailDraftReplyFree,
    AiFeature::BotBackground,
    AiFeature::MessageTranslation,
];

/// Whether a feature's usage is billable, independent of enforcement or identity.
/// Every new feature must explicitly choose its classification here.
pub const fn is_billable_feature(feature: AiFeature) -> bool {
    match feature {
        AiFeature::Memory
        | AiFeature::AiProjection
        | AiFeature::CallSummary
        | AiFeature::Dictation
        | AiFeature::ChatRename
        | AiFeature::AgentModeChoice
        | AiFeature::AgentActivitySummary
        | AiFeature::EmailFocus
        | AiFeature::NonBillableAgentSession
        | AiFeature::RoutineCodeUpgrade
        | AiFeature::EmailDraftReplyFree
        | AiFeature::BotBackground
        | AiFeature::MessageTranslation => false,
        AiFeature::Chat
        | AiFeature::Automation
        | AiFeature::DynamicCompletionsApi
        | AiFeature::ChannelBot
        | AiFeature::AiEditing
        | AiFeature::Import
        | AiFeature::AgentSession
        | AiFeature::AgentRepositoryChoice
        | AiFeature::ImageGeneration
        | AiFeature::WebSearch
        | AiFeature::RoutineCondition
        | AiFeature::EmailDraftReply => true,
    }
}
