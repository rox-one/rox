use agent_attribution::context::{Attribution, RoutineRun, scope_attribution};

use super::*;
use crate::bot_runs::in_session;
use crate::{AiAdmissionError, DenyReason};

const FREE: Uuid = Uuid::from_u128(1);
const UNREADABLE: Uuid = Uuid::from_u128(2);
const OVER: Uuid = Uuid::from_u128(3);

/// A chat allowance that is used up.
struct Exhausted;

impl AiAdmissionService for Exhausted {
    fn admit<'a>(&'a self, _: &'a RoxUserIdStr<'_>, _: AiFeature) -> AdmissionFuture<'a> {
        Box::pin(async { Err(AiAdmissionError::Denied(DenyReason::FreeAllowanceExhausted)) })
    }
}

struct Runs;

#[async_trait::async_trait]
impl FreeRuns for Runs {
    async fn is_free(&self, run: Uuid) -> Result<bool, rootcause::Report> {
        if run == UNREADABLE {
            return Err(rootcause::report!("down").into_dynamic());
        }
        Ok(run == FREE)
    }
}

#[tokio::test]
async fn only_a_free_run_passes_an_exhausted_allowance() {
    let admission = FreeRunAdmission::new(Arc::new(Exhausted), Arc::new(Runs));
    let user = RoxUserIdStr::try_from("macro|owner@example.com".to_owned()).unwrap();
    let denied = Err(AiAdmissionError::Denied(DenyReason::FreeAllowanceExhausted));
    let admit = async || admission.admit(&user, AiFeature::AgentSession).await;

    assert_eq!(admit().await, denied, "a conversation");
    for (run, admitted) in [
        (FREE, Ok(())),
        (OVER, denied),
        // The allowance answers when the run can't be read.
        (UNREADABLE, denied),
    ] {
        assert_eq!(in_session(run, admit()).await, admitted, "its agent");
        let code = Attribution {
            routine_run: Some(RoutineRun {
                routine_id: Uuid::from_u128(9),
                root_id: Uuid::from_u128(9),
                run_id: run,
                step: None,
            }),
            ..Attribution::default()
        };
        assert_eq!(scope_attribution(code, admit()).await, admitted, "its code");
        let agents_code = Attribution {
            session_id: Some(run),
            ..Attribution::default()
        };
        let asked = scope_attribution(agents_code, admit()).await;
        assert_eq!(asked, admitted, "the code its agent runs");
    }
}
