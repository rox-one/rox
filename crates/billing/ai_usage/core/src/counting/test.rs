use super::*;
use crate::ports::Usage;

const FEATURES: [(AiFeature, bool); 25] = [
    (AiFeature::Chat, true),
    (AiFeature::Memory, false),
    (AiFeature::Automation, true),
    (AiFeature::DynamicCompletionsApi, true),
    (AiFeature::ChatRename, false),
    (AiFeature::CallSummary, false),
    (AiFeature::ChannelBot, true),
    (AiFeature::AiProjection, false),
    (AiFeature::AiEditing, true),
    (AiFeature::Import, true),
    (AiFeature::AgentSession, true),
    (AiFeature::AgentRepositoryChoice, true),
    (AiFeature::AgentModeChoice, false),
    (AiFeature::AgentActivitySummary, false),
    (AiFeature::Dictation, false),
    (AiFeature::ImageGeneration, true),
    (AiFeature::EmailFocus, false),
    (AiFeature::WebSearch, true),
    (AiFeature::MessageTranslation, false),
    (AiFeature::NonBillableAgentSession, false),
    (AiFeature::RoutineCondition, true),
    (AiFeature::RoutineCodeUpgrade, false),
    (AiFeature::EmailDraftReply, true),
    (AiFeature::EmailDraftReplyFree, false),
    (AiFeature::BotBackground, false),
];

#[test]
fn enforcement_defaults_to_disabled() {
    assert_eq!(AiUsageEnforcement::default(), AiUsageEnforcement::Disabled);
    assert!(!AiUsageEnforcement::default().is_enabled());
    assert!(AiUsageEnforcement::Enabled.is_enabled());
}

#[test]
fn feature_classification_preserves_billing_policy() {
    for (feature, billable) in FEATURES {
        assert_eq!(is_billable_feature(feature), billable, "{feature:?}");
        assert_eq!(NON_BILLABLE_AI_FEATURES.contains(&feature), !billable);
    }
    let free = FEATURES.iter().filter(|(_, billable)| !billable).count();
    assert_eq!(NON_BILLABLE_AI_FEATURES.len(), free);
}

#[test]
fn counting_requires_enabled_policy_billable_feature_and_real_user() {
    let user = RoxUserIdStr::try_from("macro|quota-test@example.com").unwrap();
    // A separately parsed system identity must also be exempt, not just the static value.
    let system = RoxUserIdStr::try_from(SYSTEM_USER_ID.as_ref()).unwrap();

    for policy in [AiUsageEnforcement::Disabled, AiUsageEnforcement::Enabled] {
        for (feature, billable) in FEATURES {
            for (identity, is_system) in [(&user, false), (&system, true)] {
                let expected = policy.is_enabled() && billable && !is_system;
                assert_eq!(
                    policy.should_count(identity, feature),
                    expected,
                    "{policy:?}, {feature:?}, {identity:?}"
                );
            }
        }
    }
}

#[test]
fn only_billable_calls_no_own_key_paid_for_use_up_a_free_run() {
    let usage = |feature, own_key: Option<rox_uuid::Uuid>, user: &str| CompletionUsage {
        feature,
        user: RoxUserIdStr::try_from(user.to_owned()).unwrap(),
        entity: None,
        agent_api_key_id: own_key,
        agent_session_id: None,
        agent_user_id: None,
        bot_id: None,
        routine: None,
        sponsorship_hold_id: None,
        cost: Usage {
            amount: UsageAmount::Tokens {
                input: 500_000,
                output: 500_000,
                cache_read: 250_000,
                cache_write: 250_000,
            },
            model: "unpriced".to_owned(),
            price: None,
            created_at: chrono::Utc::now(),
        },
    };
    let person = "macro|free-run@example.com";

    let spend = free_run_spend(&usage(AiFeature::AgentSession, None, person)).unwrap();
    assert!((spend - 1.2).abs() < 1e-9, "{spend}");

    let own_key = Some(rox_uuid::Uuid::nil());
    for free in [
        usage(AiFeature::AgentSession, own_key, person),
        usage(AiFeature::ChatRename, None, person),
        usage(AiFeature::AgentSession, None, SYSTEM_USER_ID.as_ref()),
    ] {
        assert_eq!(free_run_spend(&free), None);
    }
}
