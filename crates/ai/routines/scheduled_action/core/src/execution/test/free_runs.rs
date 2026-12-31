//! Runs whose AI is free go on without their owner's consent, and stop when
//! they need more.

use super::*;
use crate::sponsorship::{
    RepositorySponsorshipGate, ScheduledSponsorshipGate, SponsoredRoutines, SponsorshipPauseReason,
    SponsorshipStatus, while_paid_for,
};
use ai_billing_core::admission::RoutineConsents;

type Gate = RepositorySponsorshipGate<InMemorySponsorshipRepo>;

/// The gate of `routine`, which its owner never agreed to pay for, with free
/// AI left in its runs.
fn unconfirmed(routine: &ScheduledAction) -> (Arc<InMemorySponsorshipRepo>, Arc<Gate>) {
    let repo = Arc::new(InMemorySponsorshipRepo::active(routine.clone()));
    {
        let mut state = repo.state.lock().unwrap();
        state.free_ai_covers = true;
        state.free_ai_left = true;
    }
    let gate = Arc::new(RepositorySponsorshipGate::new(Arc::clone(&repo)));
    (repo, gate)
}

fn host(
    gate: Arc<Gate>,
    on_prepare: impl FnOnce() + Send + 'static,
) -> InProcessExecutor<Repo, Live, PrepareHookRunner> {
    InProcessExecutor::new(
        Arc::new(Repo::default()),
        Arc::new(PrepareHookRunner::with_hook(on_prepare)),
        Arc::new(Live::default()),
        TaskTracker::new(),
        CancellationToken::new(),
    )
    .with_sponsorship(gate)
}

async fn finish(host: &InProcessExecutor<Repo, Live, PrepareHookRunner>) {
    host.tracker.close();
    tokio::time::timeout(Duration::from_secs(1), host.tracker.wait())
        .await
        .unwrap();
}

fn refusal(error: &anyhow::Error) -> Option<SponsorshipPauseReason> {
    error
        .downcast_ref::<SponsorshipDenied>()
        .map(|denied| denied.reason)
}

#[tokio::test]
async fn a_free_run_needs_no_consent_and_leaves_the_routine_on() {
    let routine = action();
    let (repo, gate) = unconfirmed(&routine);
    let host = host(gate.clone(), || {});

    host.execute_action(routine.clone()).await.unwrap();
    finish(&host).await;

    assert_eq!(host.runner.calls.load(Ordering::SeqCst), 1);
    assert!(host.repo.records.lock().unwrap()[0].is_success);
    assert!(repo.state.lock().unwrap().pause_calls.is_empty());
    let view = gate.view_sponsorship(&routine).await.unwrap();
    assert_eq!(view.status, SponsorshipStatus::Unconfirmed);
    assert_eq!((view.enabled, view.pause_reason), (routine.enabled, None));
}

#[tokio::test]
async fn an_edit_during_a_free_run_neither_stops_it_nor_switches_the_routine_off() {
    let routine = action();
    let (repo, gate) = unconfirmed(&routine);
    let live = Arc::clone(&repo);
    let host = host(gate, move || {
        let mut state = live.state.lock().unwrap();
        state.action.as_mut().unwrap().task =
            json!({"model": "test", "prompt": "system", "user_prompt": "edited"});
    });

    host.execute_action(routine).await.unwrap();
    finish(&host).await;

    assert_eq!(host.runner.calls.load(Ordering::SeqCst), 1);
    assert!(repo.state.lock().unwrap().pause_calls.is_empty());
}

#[tokio::test]
async fn a_run_past_the_free_ones_asks_for_a_consent() {
    let routine = action();
    let (repo, gate) = unconfirmed(&routine);
    // Past the month's free runs, a run begins without free AI.
    repo.state.lock().unwrap().free_ai_left = false;
    let host = host(gate, || {});

    let error = host.execute_action(routine.clone()).await.unwrap_err();
    finish(&host).await;

    assert_eq!(
        refusal(&error),
        Some(SponsorshipPauseReason::MissingConsent)
    );
    assert_eq!(host.runner.preparations.load(Ordering::SeqCst), 0);
    assert_eq!(
        repo.state.lock().unwrap().pause_calls,
        [(routine.id.unwrap(), SponsorshipPauseReason::MissingConsent)]
    );
}

#[tokio::test(start_paused = true)]
async fn an_agent_that_outspends_its_free_run_is_stopped_unless_the_owner_agreed_to_pay() {
    let routine = action();
    let run = generate_uuid_v7();
    let (repo, gate) = unconfirmed(&routine);
    let turn = async {
        tokio::time::sleep(Duration::from_secs(60)).await;
        Ok(())
    };
    while_paid_for(gate.as_ref(), &routine, None, run, turn)
        .await
        .unwrap();

    let spends = Arc::clone(&repo);
    let turn = async move {
        spends.state.lock().unwrap().free_ai_left = false;
        std::future::pending::<Result<()>>().await
    };
    let error = while_paid_for(gate.as_ref(), &routine, None, run, turn)
        .await
        .unwrap_err();
    assert_eq!(
        refusal(&error),
        Some(SponsorshipPauseReason::MissingConsent)
    );
    assert!(!repo.state.lock().unwrap().action.as_ref().unwrap().enabled);

    gate.confirm_current_test_helper(&routine).await;
    let turn = async {
        tokio::time::sleep(Duration::from_secs(60)).await;
        Ok(())
    };
    while_paid_for(gate.as_ref(), &routine, None, run, turn)
        .await
        .unwrap();
}

#[tokio::test]
async fn a_trial_is_never_free_and_its_refusal_leaves_the_routine_on() {
    let routine = action();
    let (repo, gate) = unconfirmed(&routine);
    let error = gate.authorize_trial(&routine).await.unwrap_err();
    assert_eq!(
        refusal(&error),
        Some(SponsorshipPauseReason::MissingConsent)
    );
    assert!(repo.state.lock().unwrap().pause_calls.is_empty());

    gate.confirm_current_test_helper(&routine).await;
    assert!(gate.authorize_trial(&routine).await.unwrap().is_some());
}

#[tokio::test]
async fn free_ai_starts_nothing_it_does_not_cover() {
    let routine = action();
    let refused = async |repo: &InMemorySponsorshipRepo, gate: &Gate, routine| {
        let error = gate.authorize_queue_start(routine).await.unwrap_err();
        assert_eq!(repo.state.lock().unwrap().pause_calls.len(), 1);
        refusal(&error)
    };

    // An agent that bills an account of its own.
    let (repo, gate) = unconfirmed(&routine);
    repo.state.lock().unwrap().free_ai_covers = false;
    let reason = refused(&repo, &gate, &routine).await;
    assert_eq!(reason, Some(SponsorshipPauseReason::MissingConsent));

    // A closed account.
    let (repo, gate) = unconfirmed(&routine);
    repo.state.lock().unwrap().payer_eligible = false;
    let reason = refused(&repo, &gate, &routine).await;
    assert_eq!(reason, Some(SponsorshipPauseReason::PayerUnavailable));

    // Conditions, which are weighed before a run begins.
    let conditional = ScheduledAction {
        trigger: serde_json::from_value(json!({
            "type": "events",
            "filters": [{ "events": ["email.message_received"], "condition": "it is urgent" }],
        }))
        .unwrap(),
        ..routine.clone()
    };
    let (repo, gate) = unconfirmed(&conditional);
    let reason = refused(&repo, &gate, &conditional).await;
    assert_eq!(reason, Some(SponsorshipPauseReason::MissingConsent));
}

#[tokio::test]
async fn a_free_runs_code_may_use_ai_but_not_start_agent_sessions() {
    let routine = action();
    let step = step_of(routine.id.unwrap());
    let (repo, gate) = unconfirmed(&routine);
    let routines = SponsoredRoutines::new(gate.clone());

    assert_eq!(routines.check(step, AiFeature::Chat).await, Ok(()));
    assert!(repo.state.lock().unwrap().pause_calls.is_empty());
    let refused = Err(AiAdmissionError::RoutineConsent);
    assert_eq!(routines.check(step, AiFeature::AgentSession).await, refused);

    repo.state.lock().unwrap().free_ai_left = false;
    assert_eq!(routines.check(step, AiFeature::Chat).await, refused);
}
