use agent_attribution::context::{Attribution, RoutineRun, scope_attribution};
use rox_uuid::Uuid;

use super::*;

#[tokio::test]
async fn a_request_spends_for_its_session_and_its_routine_run() {
    assert_eq!(current(), RequestAttribution::default());

    let session = Uuid::from_u128(1);
    let run = RoutineRun {
        routine_id: Uuid::from_u128(2),
        run_id: Uuid::from_u128(3),
        root_id: Uuid::from_u128(4),
        step: Some(5),
    };
    let attribution = Attribution {
        session_id: Some(session),
        routine_run: Some(run),
        ..Attribution::default()
    };
    let request = scope_attribution(attribution, async { current() }).await;

    assert_eq!(
        request,
        RequestAttribution {
            agent_session_id: Some(session),
            routine: Some(RoutineUsage {
                routine_id: run.routine_id,
                root_id: run.root_id,
                run_id: Some(run.run_id),
                step: Some(5),
            }),
        }
    );
}
