//! The month's count, its limit and the runs whose AI is free.

use agent_attribution::context::{Attribution, RoutineRun, scope_attribution};
use ai_admission::free_runs::{FreeRunAdmission, FreeRuns};
use ai_admission::pg_free_runs::PgFreeRuns;
use ai_admission::{AdmissionFuture, AiAdmissionError, AiAdmissionService};
use ai_usage_core::{
    AiFeature, CompletionUsage, FREE_RUN_AI_USD, ModelPricing, Price, RoutineUsage, Usage,
    UsageAmount, UsageContext,
};
use ai_usage_outbound::PgUsageRepo;
use chrono::TimeZone;
use rox_user_id::user_id::RoxUserIdStr;
use scheduled_action_core::models::ScheduledAction;
use scheduled_action_core::sponsorship::{
    NewSponsorshipConsent, RepositorySponsorshipGate, ScheduledSponsorshipGate, SponsorshipDenied,
    SponsorshipRepository, requires_paid_sponsorship,
};
use std::sync::Arc;

use super::*;
use crate::pg_sponsorship_repo::{PgSponsorshipRepo, test::consent};

fn december() -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2026, 12, 10, 12, 0, 0).unwrap()
}

fn user() -> RoxUserIdStr<'static> {
    RoxUserIdStr::try_from(USER_A.to_owned()).unwrap()
}

impl Fixture {
    async fn start(
        &self,
        key: RunKey,
        at: DateTime<Utc>,
        monthly_limit: Option<u32>,
    ) -> (Uuid, BeginRun) {
        let run_id = generate_uuid_v7();
        let run = NewRun {
            action_id: self.routine,
            key,
            run_id,
            started_at: at,
            dry_run: None,
            monthly_limit,
        };
        (run_id, self.log.begin(run).await.unwrap())
    }

    async fn by_hand(&self, at: DateTime<Utc>, limit: Option<u32>) -> (Uuid, BeginRun) {
        self.start(RunKey::Manual(generate_uuid_v7()), at, limit)
            .await
    }

    async fn counted(&self, at: DateTime<Utc>) -> u32 {
        self.log.count(&user(), month_of(at)).await.unwrap()
    }

    async fn set_count(&self, runs: i32) {
        sqlx::query!("UPDATE scheduled_action_run_month SET runs = $1", runs)
            .execute(&self.pool)
            .await
            .unwrap();
    }

    /// Whether a call the run or its session made counts toward the allowance.
    async fn call_counts(&self, stamped: Option<Uuid>, session: Option<Uuid>) -> bool {
        self.priced_call_counts(stamped, session, None, true).await
    }

    /// The same for a call that cost `usd`, recorded with `count_usage`.
    async fn priced_call_counts(
        &self,
        stamped: Option<Uuid>,
        session: Option<Uuid>,
        usd: Option<f32>,
        count_usage: bool,
    ) -> bool {
        self.recorded_counts(&self.call(stamped, session, usd), count_usage)
            .await
    }

    async fn recorded_counts(&self, usage: &CompletionUsage, count_usage: bool) -> bool {
        PgUsageRepo::insert_usage_in(&self.pool, usage, count_usage)
            .await
            .unwrap()
    }

    /// A call the run or its session made, priced at `usd` if at all.
    fn call(
        &self,
        stamped: Option<Uuid>,
        session: Option<Uuid>,
        usd: Option<f32>,
    ) -> CompletionUsage {
        CompletionUsage {
            feature: AiFeature::AgentSession,
            user: user(),
            entity: None,
            agent_api_key_id: None,
            agent_session_id: session,
            agent_user_id: None,
            routine: stamped.map(|run| RoutineUsage {
                routine_id: self.routine,
                root_id: self.routine,
                run_id: Some(run),
                step: Some(0),
            }),
            bot_id: None,
            sponsorship_hold_id: None,
            cost: Usage {
                amount: UsageAmount::Tokens {
                    input: 1,
                    output: 1,
                    cache_read: 0,
                    cache_write: 0,
                },
                model: "claude-opus-5".into(),
                price: usd.map(|total| Price {
                    pricing: ModelPricing::Tokens {
                        input: 1.0,
                        output: 1.0,
                        cache_read: None,
                        cache_write: None,
                    },
                    total,
                }),
                created_at: Utc::now(),
            },
        }
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_month_counts_each_run_once_and_the_next_starts_again(pool: PgPool) {
    let f = fixture(pool).await;
    let key = RunKey::Planned(december());
    assert_eq!(f.start(key, december(), None).await.1, BeginRun::Started);
    // Its process died: the same firing again is the same run.
    let (again, begun) = f.start(key, december(), None).await;
    assert_eq!(begun, BeginRun::Started);
    assert_eq!(f.counted(december()).await, 1);
    f.log
        .finish(again, RunStatus::Failed, december())
        .await
        .unwrap();
    assert_eq!(f.start(key, december(), None).await.1, BeginRun::AlreadyRan);

    f.by_hand(december(), None).await;
    assert_eq!(f.counted(december()).await, 2, "a failed run counts");

    let january = Utc.with_ymd_and_hms(2027, 1, 1, 0, 0, 0).unwrap();
    f.by_hand(january, None).await;
    assert_eq!(f.counted(january).await, 1);
    assert_eq!(f.counted(december()).await, 2);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_trial_is_not_counted(pool: PgPool) {
    let f = fixture(pool).await;
    let action = sample_action(user_owner(USER_A), "trial");
    let run_id = generate_uuid_v7();
    let trial = NewRun {
        action_id: f.routine,
        key: RunKey::Manual(run_id),
        run_id,
        started_at: december(),
        dry_run: Some(scheduled_action_core::dry_run::DryRun {
            by_person: true,
            definition: DefinitionDigest::of(&action.task, &action.trigger).unwrap(),
        }),
        monthly_limit: Some(0),
    };
    assert_eq!(f.log.begin(trial).await.unwrap(), BeginRun::Started);
    assert_eq!(f.counted(december()).await, 0);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_run_past_the_limit_is_refused_on_record_and_only_the_first_says_so(pool: PgPool) {
    let f = fixture(pool).await;
    let limit = Some(2);
    for _ in 0..2 {
        assert_eq!(
            f.by_hand(december(), limit).await.1,
            BeginRun::Started,
            "up to the limit"
        );
    }
    for first in [true, false] {
        let (run, begun) = f.by_hand(december(), limit).await;
        assert_eq!(begun, BeginRun::MonthlyLimitReached { first });
        f.log
            .finish(run, RunStatus::LimitReached, december())
            .await
            .unwrap();
    }
    assert_eq!(f.counted(december()).await, 2);
    let statuses = f.statuses().await;
    assert_eq!(
        statuses
            .iter()
            .filter(|(_, s)| s == "limit_reached")
            .count(),
        2
    );
    assert!(f.reasons().await.is_empty(), "a refusal isn't a failure");

    // An upgrade lifts it at once.
    assert_eq!(f.by_hand(december(), None).await.1, BeginRun::Started);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_refused_attempt_that_died_does_not_run_later_uncounted(pool: PgPool) {
    let f = fixture(pool).await;
    f.by_hand(december(), Some(1)).await;
    let key = RunKey::Planned(december());
    for first in [true, false] {
        assert_eq!(
            f.start(key, december(), Some(1)).await.1,
            BeginRun::MonthlyLimitReached { first }
        );
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn runs_that_start_together_do_not_pass_the_limit(pool: PgPool) {
    let f = fixture(pool.clone()).await;
    let bot = insert_agent(&pool, USER_A, "other", "in-memory").await;
    let mut routines = vec![f.routine];
    for _ in 0..7 {
        routines.push(bots_routine(&pool, USER_A, bot, &[]).await.id.unwrap());
    }
    let starts = routines.into_iter().map(|action_id| {
        let run_id = generate_uuid_v7();
        let log = f.log.clone();
        tokio::spawn(async move {
            log.begin(NewRun {
                action_id,
                key: RunKey::Manual(run_id),
                run_id,
                started_at: december(),
                dry_run: None,
                monthly_limit: Some(3),
            })
            .await
            .unwrap()
        })
    });
    let mut started = 0;
    let mut told = 0;
    for start in starts.collect::<Vec<_>>() {
        match start.await.unwrap() {
            BeginRun::Started => started += 1,
            BeginRun::MonthlyLimitReached { first } => told += i32::from(first),
            other => panic!("{other:?}"),
        }
    }
    assert_eq!((started, told), (3, 1));
    assert_eq!(f.counted(december()).await, 3);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_run_put_off_is_counted_when_it_starts(pool: PgPool) {
    let f = fixture(pool).await;
    let key = RunKey::Planned(december());
    let (run, _) = f.start(key, december(), None).await;
    sqlx::query!(
        "UPDATE scheduled_action SET claimed = now(), claim_token = $2 WHERE id = $1",
        f.routine,
        run,
    )
    .execute(&f.pool)
    .await
    .unwrap();

    f.log.postpone(run, december()).await.unwrap();
    assert_eq!(f.counted(december()).await, 0);
    f.start(key, december(), None).await;
    assert_eq!(f.counted(december()).await, 1);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_ai_of_the_first_ten_thousand_runs_counts_toward_no_allowance(pool: PgPool) {
    let f = fixture(pool).await;
    let free_runs = PgFreeRuns::new(f.pool.clone());
    f.by_hand(december(), None).await;
    f.set_count(9_999).await;

    let (free, _) = f.by_hand(december(), None).await;
    assert!(free_runs.is_free(free).await.unwrap());
    assert!(!f.call_counts(None, Some(free)).await, "its agent");
    assert!(!f.call_counts(Some(free), None).await, "its code");
    assert!(f.call_counts(None, None).await, "anything else");

    // While it waits for its owner, talk in its session is a conversation.
    f.log.set_waiting(free, true).await.unwrap();
    assert!(!free_runs.is_free(free).await.unwrap());
    assert!(f.call_counts(None, Some(free)).await);
    f.log.set_waiting(free, false).await.unwrap();

    // Its last calls are recorded a moment after it ended.
    f.log
        .finish(free, RunStatus::Completed, Utc::now())
        .await
        .unwrap();
    assert!(!free_runs.is_free(free).await.unwrap());
    assert!(!f.call_counts(None, Some(free)).await);
    sqlx::query!(
        "UPDATE scheduled_action_run SET finished_at = now() - interval '1 minute' WHERE run_id = $1",
        free,
    )
    .execute(&f.pool)
    .await
    .unwrap();
    assert!(f.call_counts(None, Some(free)).await, "follow-up chat");

    let (past, begun) = f.by_hand(december(), None).await;
    assert_eq!(begun, BeginRun::Started, "a plan without a limit goes on");
    assert!(!free_runs.is_free(past).await.unwrap());
    assert!(f.call_counts(None, Some(past)).await);
    assert!(f.call_counts(Some(past), None).await);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_free_run_past_its_free_ai_uses_the_allowance(pool: PgPool) {
    let f = fixture(pool).await;
    let free_runs = PgFreeRuns::new(f.pool.clone());
    let (run, _) = f.by_hand(december(), None).await;
    let most = Some(FREE_RUN_AI_USD as f32 * 0.75);

    // Work nobody is billed for takes nothing from the free AI.
    let title = CompletionUsage {
        feature: AiFeature::ChatRename,
        ..f.call(None, Some(run), Some(5.0))
    };
    assert!(!f.recorded_counts(&title, false).await);
    assert!(free_runs.is_free(run).await.unwrap());
    assert!(!f.priced_call_counts(None, Some(run), most, true).await);
    assert!(free_runs.is_free(run).await.unwrap());
    // The session and the code share it, and the call that reaches it is free.
    assert!(!f.priced_call_counts(Some(run), None, most, true).await);

    assert!(!free_runs.is_free(run).await.unwrap());
    assert!(f.call_counts(None, Some(run)).await, "its agent");
    assert!(f.call_counts(Some(run), None).await, "its code");

    let (next, _) = f.by_hand(december(), None).await;
    assert!(
        free_runs.is_free(next).await.unwrap(),
        "each run has its own"
    );
    assert!(!f.call_counts(Some(next), None).await);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_persons_run_past_its_free_ai_is_charged_only_with_a_confirmed_consent(pool: PgPool) {
    let mut f = fixture(pool.clone()).await;
    let actions = Arc::new(test_repo(pool.clone()));
    let paid = ScheduledAction {
        task: serde_json::json!({"steps": [{
            "type": "agent",
            "model": "claude-opus-5",
            "instructions": "Summarize",
        }]}),
        ..sample_action(user_owner(USER_A), "digest")
    };
    assert!(requires_paid_sponsorship(&paid));
    let routine = actions.create_action(paid, None).await.unwrap();
    f.routine = routine.id.unwrap();
    let sponsorship = Arc::new(PgSponsorshipRepo::new(pool, actions));
    let gate = RepositorySponsorshipGate::new(Arc::clone(&sponsorship));
    assert_eq!(gate.authorize_queue_start(&routine).await.unwrap(), None);
    let (run, _) = f.by_hand(december(), None).await;
    let most = Some(FREE_RUN_AI_USD as f32);
    let next_send = async || gate.authorize_paid_send(&routine, None, run).await;
    assert_eq!(next_send().await.unwrap(), None, "no one agreed to pay");
    assert!(!f.priced_call_counts(Some(run), None, most, true).await);
    assert!(next_send().await.unwrap_err().is::<SponsorshipDenied>());

    // What was in flight as the run was stopped.
    assert!(!f.priced_call_counts(None, Some(run), most, true).await);

    let agreed = NewSponsorshipConsent {
        payer_user_id: USER_A.to_owned(),
        confirmed_by_user_id: USER_A.to_owned(),
        ..consent(f.routine, 5_000_000, "digest")
    };
    sponsorship.insert_confirmed_consent(agreed).await.unwrap();
    assert!(f.priced_call_counts(None, Some(run), most, true).await);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn calls_recorded_at_once_cannot_all_pass_the_free_ai(pool: PgPool) {
    let f = fixture(pool).await;
    let (run, _) = f.by_hand(december(), None).await;
    let cost = Some(FREE_RUN_AI_USD as f32 * 0.5);
    let call = || f.priced_call_counts(Some(run), None, cost, true);

    let (a, b, c, d) = tokio::join!(call(), call(), call(), call());
    assert_eq!([a, b, c, d].into_iter().filter(|counts| !counts).count(), 2);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_run_uses_up_its_free_ai_with_enforcement_off(pool: PgPool) {
    let f = fixture(pool).await;
    let free_runs = PgFreeRuns::new(f.pool.clone());
    let (run, _) = f.by_hand(december(), None).await;
    let most = Some(FREE_RUN_AI_USD as f32);

    assert!(!f.priced_call_counts(None, Some(run), most, false).await);

    assert!(!free_runs.is_free(run).await.unwrap());
    // Past it nothing starts to count that enforcement leaves alone.
    assert!(!f.priced_call_counts(None, Some(run), most, false).await);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_model_without_a_price_uses_up_the_free_ai_too(pool: PgPool) {
    let f = fixture(pool).await;
    let free_runs = PgFreeRuns::new(f.pool.clone());
    let (run, _) = f.by_hand(december(), None).await;
    let mut call = f.call(None, Some(run), None);
    call.cost.amount = UsageAmount::Tokens {
        input: 400_000,
        output: 100_000,
        cache_read: 400_000,
        cache_write: 0,
    };

    // 0.6 USD each at the rates that stand in for the missing price.
    f.recorded_counts(&call, false).await;
    assert!(free_runs.is_free(run).await.unwrap());
    f.recorded_counts(&call, false).await;
    assert!(!free_runs.is_free(run).await.unwrap());

    let priced: i64 = sqlx::query_scalar("SELECT COUNT(total) FROM ai_usage")
        .fetch_one(&f.pool)
        .await
        .unwrap();
    assert_eq!(priced, 0, "the calls stay on record as unpriced");
}

/// An allowance that is used up.
struct NothingLeft;

impl AiAdmissionService for NothingLeft {
    fn admit<'a>(&'a self, _: &'a RoxUserIdStr<'_>, _: AiFeature) -> AdmissionFuture<'a> {
        Box::pin(async { Err(AiAdmissionError::Unavailable) })
    }
}

/// Requests to any service, such as AI document edits: what admits one and
/// what records it must mean the same run.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_request_admitted_as_free_uses_up_the_free_ai_of_its_run(pool: PgPool) {
    let f = fixture(pool).await;
    let admission = FreeRunAdmission::new(
        Arc::new(NothingLeft),
        Arc::new(PgFreeRuns::new(f.pool.clone())),
    );
    let recorder = ai_usage_outbound::composition::pg_recorder(f.pool.clone());
    let user = user();

    for by_agent in [false, true] {
        let (run, _) = f.by_hand(december(), None).await;
        let request = if by_agent {
            // The code its agent runs; the run's session has the run's id.
            Attribution {
                session_id: Some(run),
                ..Attribution::default()
            }
        } else {
            Attribution {
                routine_run: Some(RoutineRun {
                    routine_id: f.routine,
                    run_id: run,
                    root_id: f.routine,
                    step: Some(0),
                }),
                ..Attribution::default()
            }
        };
        scope_attribution(request, async {
            admission.admit(&user, AiFeature::AiEditing).await.unwrap();
            let edit = UsageContext::new(AiFeature::AiEditing, user.clone());
            let amount = UsageAmount::Tokens {
                input: 0,
                output: 1_000_000,
                cache_read: 0,
                cache_write: 0,
            };
            recorder.record(edit.into_event("rox-r1-max".into(), amount));
            // Recorded a moment later, off the request.
            tokio::time::timeout(std::time::Duration::from_secs(5), async {
                while admission.admit(&user, AiFeature::AiEditing).await.is_ok() {
                    tokio::time::sleep(std::time::Duration::from_millis(10)).await;
                }
            })
            .await
            .expect("the edit counts toward the run's free AI");
        })
        .await;
    }
}
