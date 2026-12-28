use super::*;
use ai_usage_core::AiFeature;
use rox_user_id::user_id::RoxUserIdStr;

/// What the host's lookup does.
enum Lookup {
    Answers(bool),
    Fails,
    Hangs,
}

#[async_trait::async_trait]
impl DirectAiPolicy for Lookup {
    async fn requires_direct(&self, _: &UsageContext) -> anyhow::Result<bool> {
        match self {
            Self::Answers(direct) => Ok(*direct),
            Self::Fails => anyhow::bail!("the database is away"),
            Self::Hangs => std::future::pending().await,
        }
    }
}

fn usage() -> UsageContext {
    UsageContext::new(
        AiFeature::Chat,
        RoxUserIdStr::try_from_email("test@rox.one").unwrap(),
    )
}

#[tokio::test]
async fn the_hosts_answer_decides_for_a_person() {
    for direct in [true, false] {
        assert_eq!(
            decide(Some(&Lookup::Answers(direct)), &usage()).await,
            direct
        );
    }
}

#[tokio::test(start_paused = true)]
async fn what_cannot_be_told_is_direct() {
    assert!(decide(Some(&Lookup::Fails), &usage()).await);
    assert!(decide(Some(&Lookup::Hangs), &usage()).await);
    assert!(decide(None, &usage()).await);
    assert!(
        decide(
            Some(&Lookup::Answers(false)),
            &UsageContext::system(AiFeature::CallSummary)
        )
        .await
    );
}

#[tokio::test]
async fn an_agents_own_key_keeps_its_provider() {
    let usage = usage().with_agent_api_key(Default::default());
    assert!(!decide(Some(&Lookup::Answers(true)), &usage).await);
}

#[tokio::test]
async fn the_rule_is_off_when_unset() {
    // Tests run without the variable, and no policy is installed.
    assert!(!requires_direct(&UsageContext::system(AiFeature::CallSummary)).await);
}

#[test]
fn only_an_explicit_off_is_off() {
    for off in ["", " ", "false", "False", "0", "off"] {
        assert!(!is_on(off), "`{off}`");
    }
    for on in ["true", "1", "on", "ture"] {
        assert!(is_on(on), "`{on}`");
    }
}
