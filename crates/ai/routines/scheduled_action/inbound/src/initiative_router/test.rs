use std::sync::{Arc, Mutex};

use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use chrono::{DateTime, NaiveDate, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use scheduled_action_core::initiative::answers::{
    AnswerStore, KeptAnswer, LookOutcome, LookReason, Posted, ProposalState,
};
use scheduled_action_core::initiative::pace::Pace;
use scheduled_action_core::initiative::proposals::Proposal;
use scheduled_action_core::initiative::questions::{
    Asked, NewQuestion, OwnerProfile, QuestionState, QuestionStore, Remembered, Understanding,
};
use scheduled_action_core::initiative::settings::{InitiativePlan, ProposalKind};
use scheduled_action_core::initiative::{InitiativeBot, InitiativeStore, OwnerZones};
use serde_json::{Value, json};
use tower::ServiceExt;

use super::*;
use crate::axum_router::test::{FakeAuth, request};

const BOT: Uuid = Uuid::from_u128(7);
const PROPOSAL: Uuid = Uuid::from_u128(9);

/// The one bot's initiative.
#[derive(Default)]
struct Store(Mutex<Initiative>);

impl Store {
    fn view(&self, bot: BotId) -> Option<Initiative> {
        (bot.as_uuid() == BOT).then(|| self.0.lock().unwrap().clone())
    }
}

#[async_trait::async_trait]
impl InitiativeStore for Store {
    async fn get(
        &self,
        _: &RoxUserIdStr<'static>,
        bot: BotId,
    ) -> anyhow::Result<Option<Initiative>> {
        Ok(self.view(bot))
    }

    async fn set(
        &self,
        _: &RoxUserIdStr<'static>,
        bot: BotId,
        enabled: bool,
        plan: &InitiativePlan,
    ) -> anyhow::Result<Option<Initiative>> {
        *self.0.lock().unwrap() = Initiative {
            enabled,
            plan: plan.clone(),
            ..Initiative::default()
        };
        Ok(self.view(bot))
    }

    async fn enabled(&self) -> anyhow::Result<Vec<InitiativeBot>> {
        unimplemented!()
    }

    async fn take_day(&self, _: BotId, _: NaiveDate, _: DateTime<Utc>) -> anyhow::Result<bool> {
        unimplemented!()
    }

    async fn take_event_look(
        &self,
        _: BotId,
        _: NaiveDate,
        _: u8,
        _: DateTime<Utc>,
        _: DateTime<Utc>,
    ) -> anyhow::Result<bool> {
        unimplemented!()
    }

    async fn is_on(&self, _: BotId) -> anyhow::Result<bool> {
        unimplemented!()
    }
}

/// One proposal of the bot, and whether it is refused.
struct Answers(Mutex<BroughtProposal>);

#[async_trait::async_trait]
impl AnswerStore for Answers {
    async fn brought(
        &self,
        _: BotId,
        _: &Posted,
        _: &[Proposal],
        _: DateTime<Utc>,
    ) -> anyhow::Result<()> {
        unimplemented!()
    }

    async fn recent(
        &self,
        _: &RoxUserIdStr<'static>,
        bot: BotId,
    ) -> anyhow::Result<Option<Vec<BroughtProposal>>> {
        Ok((bot.as_uuid() == BOT).then(|| vec![self.0.lock().unwrap().clone()]))
    }

    async fn find(
        &self,
        _: &RoxUserIdStr<'static>,
        proposal: Uuid,
    ) -> anyhow::Result<Option<(BotId, BroughtProposal)>> {
        let one = self.0.lock().unwrap().clone();
        Ok((proposal == one.id).then(|| (BotId::new_from_uuid(BOT), one)))
    }

    async fn answer(&self, _: Uuid, answer: KeptAnswer) -> anyhow::Result<bool> {
        let mut one = self.0.lock().unwrap();
        if one.state != ProposalState::Open {
            return Ok(false);
        }
        one.state = match answer {
            KeptAnswer::Accepted => ProposalState::Accepted,
            KeptAnswer::Postponed(_) => ProposalState::Postponed,
            KeptAnswer::Declined(_) => ProposalState::Declined,
            KeptAnswer::Reopened => unimplemented!(),
        };
        Ok(true)
    }

    async fn take_due(
        &self,
        _: BotId,
        _: DateTime<Utc>,
        _: DateTime<Utc>,
    ) -> anyhow::Result<Vec<(Uuid, Proposal)>> {
        unimplemented!()
    }

    async fn returned(&self, _: &[Uuid], _: &Posted) -> anyhow::Result<()> {
        unimplemented!()
    }

    async fn pace(
        &self,
        _: &RoxUserIdStr<'static>,
        _: BotId,
        _: DateTime<Utc>,
    ) -> anyhow::Result<Pace> {
        unimplemented!()
    }

    async fn refused(&self, _: BotId) -> anyhow::Result<Vec<Refusal>> {
        let one = self.0.lock().unwrap();
        Ok(vec![Refusal {
            id: one.id,
            kind: one.kind,
            title: one.title.clone(),
            similar: true,
        }])
    }

    async fn forget_refusal(
        &self,
        _: &RoxUserIdStr<'static>,
        refusal: Uuid,
    ) -> anyhow::Result<bool> {
        Ok(refusal == self.0.lock().unwrap().id)
    }

    async fn looked(&self, _: BotId, _: &LookRecord) -> anyhow::Result<()> {
        unimplemented!()
    }

    async fn looks(&self, _: BotId) -> anyhow::Result<Vec<LookRecord>> {
        Ok(vec![LookRecord {
            at: "2026-09-22T14:00:00Z".parse().unwrap(),
            reason: LookReason::Events,
            outcome: LookOutcome::Silent,
            note: Some("All answered.".into()),
        }])
    }
}

/// One question of the bot, and the profile its answer is kept in.
struct Asks(Mutex<AskedQuestion>);

#[async_trait::async_trait]
impl QuestionStore for Asks {
    async fn asked(&self, _: &RoxUserIdStr<'static>, _: DateTime<Utc>) -> anyhow::Result<Asked> {
        unimplemented!()
    }

    async fn take(
        &self,
        _: &RoxUserIdStr<'static>,
        _: BotId,
        _: &NewQuestion,
        _: DateTime<Utc>,
    ) -> anyhow::Result<bool> {
        unimplemented!()
    }

    async fn give_back(&self, _: Uuid) -> anyhow::Result<()> {
        unimplemented!()
    }

    async fn recent(
        &self,
        _: &RoxUserIdStr<'static>,
        bot: BotId,
    ) -> anyhow::Result<Option<Vec<AskedQuestion>>> {
        Ok((bot.as_uuid() == BOT).then(|| vec![self.0.lock().unwrap().clone()]))
    }

    async fn find(
        &self,
        _: &RoxUserIdStr<'static>,
        question: Uuid,
    ) -> anyhow::Result<Option<AskedQuestion>> {
        let one = self.0.lock().unwrap().clone();
        Ok((question == one.id).then_some(one))
    }

    async fn settle(&self, _: Uuid, state: QuestionState) -> anyhow::Result<bool> {
        let mut one = self.0.lock().unwrap();
        let open = one.state == QuestionState::Open;
        one.state = state;
        Ok(open)
    }
}

#[async_trait::async_trait]
impl OwnerProfile for Asks {
    async fn understanding(&self, _: &RoxUserIdStr<'static>) -> anyhow::Result<Understanding> {
        unimplemented!()
    }

    async fn remember(
        &self,
        _: &RoxUserIdStr<'static>,
        _: &str,
        said: String,
        _: Uuid,
    ) -> anyhow::Result<Remembered> {
        Ok(if said.ends_with("too much") {
            Remembered::Full
        } else {
            Remembered::Kept
        })
    }

    async fn close_topic(&self, _: &RoxUserIdStr<'static>, _: &str) -> anyhow::Result<bool> {
        Ok(true)
    }
}

struct NoZones;

#[async_trait::async_trait]
impl OwnerZones for NoZones {
    async fn time_zone(&self, _: &RoxUserIdStr<'static>) -> Option<String> {
        None
    }
}

fn app(store: &Arc<Store>) -> Router {
    let answers = Answers(Mutex::new(BroughtProposal {
        id: PROPOSAL,
        message_id: Uuid::from_u128(10),
        kind: ProposalKind::Scenario,
        title: "Answer Bea".into(),
        offer: Some("Write a draft.".into()),
        state: ProposalState::Open,
        postponed_until: None,
        declined: None,
    }));
    let asks = Arc::new(Asks(Mutex::new(AskedQuestion {
        id: PROPOSAL,
        message_id: Uuid::from_u128(11),
        topic: "rhythm".into(),
        text: "When do you plan?".into(),
        options: vec!["Monday".into(), "Friday".into()],
        state: QuestionState::Open,
    })));
    let bots: Arc<dyn InitiativeStore> = store.clone();
    initiative_router(InitiativeRouterState {
        answers: InitiativeAnswers::new(bots, Arc::new(answers), Arc::new(NoZones)),
        questions: Questions::new(asks.clone(), asks),
        settings: InitiativeSettings::new(Arc::clone(store) as _),
        authorization_state: RoxAuthorizationState::new(Arc::new(FakeAuth)),
    })
}

fn path(bot: Uuid) -> String {
    format!("/scheduled-actions/initiative/bots/{bot}")
}

#[tokio::test]
async fn the_owner_reads_it_and_turns_it_on() {
    let app = app(&Arc::default());
    let (status, initiative) = request(&app, "GET", &path(BOT), "owner", Value::Null).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        initiative,
        json!({
            "enabled": false,
            "onSchedule": true,
            "onEvents": true,
            "kinds": ["scenario", "automation", "collection", "brief", "insight"],
            "fromHour": 9,
            "untilHour": 19,
            "weekends": false,
            "eventLooksADay": 3,
            "lastDay": null,
            "lastProposedAt": null,
            "unavailable": false,
        })
    );

    let on = json!({"enabled": true});
    let (status, initiative) = request(&app, "PUT", &path(BOT), "owner", on.clone()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(initiative["enabled"], true);

    let unknown = path(Uuid::from_u128(8));
    let (status, _) = request(&app, "GET", &unknown, "owner", Value::Null).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
    let (status, _) = request(&app, "PUT", &unknown, "owner", on).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_program_does_not_turn_it_on() {
    let store = Arc::new(Store::default());
    let app = app(&store);
    let on = json!({"enabled": true});
    for token in ["agent", "routine", "key"] {
        let (status, _) = request(&app, "PUT", &path(BOT), token, on.clone()).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{token}");
    }
    let from_code = Request::builder()
        .method("PUT")
        .uri(path(BOT))
        .header(header::AUTHORIZATION, "Bearer owner")
        .header(rox_authorization_inbound::CODE_EXECUTION_HEADER, "1")
        .header(header::CONTENT_TYPE, "application/json")
        .body(Body::from(on.to_string()))
        .unwrap();
    let response = app.oneshot(from_code).await.unwrap();
    assert_eq!(response.status(), StatusCode::FORBIDDEN);
    assert!(!store.0.lock().unwrap().enabled);
}

#[tokio::test]
async fn the_owner_changes_what_it_may_bring() {
    let app = app(&Arc::default());
    let brief = json!({"enabled": true, "kinds": ["brief"], "onEvents": false});
    let (status, initiative) = request(&app, "PUT", &path(BOT), "owner", brief).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(initiative["kinds"], json!(["brief"]));

    // Turning it off and on keeps the plan.
    let off = json!({"enabled": false});
    let (_, initiative) = request(&app, "PUT", &path(BOT), "owner", off).await;
    assert_eq!(initiative["onEvents"], false);

    let never = json!({"enabled": true, "onSchedule": false});
    let (status, _) = request(&app, "PUT", &path(BOT), "owner", never).await;
    assert_eq!(status, StatusCode::BAD_REQUEST);
}

fn answer_path(proposal: Uuid) -> String {
    format!("/scheduled-actions/initiative/proposals/{proposal}/answer")
}

#[tokio::test]
async fn the_owner_answers_what_the_bot_brought_once() {
    let app = app(&Arc::default());
    let brought = format!("{}/proposals", path(BOT));
    let (status, list) = request(&app, "GET", &brought, "owner", Value::Null).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        list,
        json!([{
            "id": PROPOSAL,
            "messageId": Uuid::from_u128(10),
            "kind": "scenario",
            "title": "Answer Bea",
            "offer": "Write a draft.",
            "state": "open",
            "postponedUntil": null,
            "declined": null,
        }])
    );

    let answer = answer_path(PROPOSAL);
    for token in ["agent", "routine", "key"] {
        let accept = json!({"answer": "accept"});
        let (status, _) = request(&app, "POST", &answer, token, accept).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{token}");
    }
    for unreadable in [
        json!({"answer": "postpone"}),
        json!({"answer": "postpone", "until": "never"}),
        json!({"answer": "accept", "scope": "kind"}),
    ] {
        let (status, _) = request(&app, "POST", &answer, "owner", unreadable.clone()).await;
        assert!(status.is_client_error(), "{unreadable}");
    }
    let later = json!({"answer": "postpone", "until": "two_hours"});
    let (status, answered) = request(&app, "POST", &answer, "owner", later.clone()).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(answered["state"], "postponed");
    let (status, _) = request(&app, "POST", &answer, "owner", later.clone()).await;
    assert_eq!(status, StatusCode::CONFLICT);
    let unknown = answer_path(Uuid::from_u128(8));
    let (status, _) = request(&app, "POST", &unknown, "owner", later).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn refusing_a_kind_changes_the_plan() {
    let store = Arc::new(Store::default());
    let app = app(&store);
    let kind = json!({"answer": "decline", "scope": "kind"});
    let (status, _) = request(&app, "POST", &answer_path(PROPOSAL), "owner", kind).await;
    assert_eq!(status, StatusCode::OK);
    let kinds = store.0.lock().unwrap().plan.kinds.clone();
    assert!(!kinds.contains(&ProposalKind::Scenario));
}

#[tokio::test]
async fn the_owner_reads_the_looks_and_takes_a_refusal_back() {
    let app = app(&Arc::default());
    for (what, expected) in [
        (
            "looks",
            json!([{
                "at": "2026-09-22T14:00:00Z",
                "reason": "events",
                "outcome": "silent",
                "note": "All answered.",
            }]),
        ),
        (
            "refusals",
            json!([{"id": PROPOSAL, "kind": "scenario", "title": "Answer Bea", "similar": true}]),
        ),
    ] {
        let (status, list) = request(
            &app,
            "GET",
            &format!("{}/{what}", path(BOT)),
            "owner",
            Value::Null,
        )
        .await;
        assert_eq!((status, list), (StatusCode::OK, expected));
        let unknown = format!("{}/{what}", path(Uuid::from_u128(8)));
        let (status, _) = request(&app, "GET", &unknown, "owner", Value::Null).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
    }
    let refusal = |id: Uuid| format!("/scheduled-actions/initiative/refusals/{id}");
    let (status, _) = request(&app, "DELETE", &refusal(PROPOSAL), "agent", Value::Null).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (status, _) = request(&app, "DELETE", &refusal(PROPOSAL), "owner", Value::Null).await;
    assert_eq!(status, StatusCode::NO_CONTENT);
    let (status, _) = request(&app, "DELETE", &refusal(BOT), "owner", Value::Null).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn the_owner_answers_what_the_bot_asked_once() {
    let app = app(&Arc::default());
    let asked = format!("{}/questions", path(BOT));
    let (status, list) = request(&app, "GET", &asked, "owner", Value::Null).await;
    assert_eq!(status, StatusCode::OK);
    assert_eq!(
        list,
        json!([{
            "id": PROPOSAL,
            "messageId": Uuid::from_u128(11),
            "topic": "rhythm",
            "text": "When do you plan?",
            "options": ["Monday", "Friday"],
            "state": "open",
        }])
    );
    let unknown = format!("{}/questions", path(Uuid::from_u128(8)));
    let (status, _) = request(&app, "GET", &unknown, "owner", Value::Null).await;
    assert_eq!(status, StatusCode::NOT_FOUND);

    let answer = |id: Uuid| format!("/scheduled-actions/initiative/questions/{id}/answer");
    let friday = json!({"answer": "tell", "text": "Friday"});
    for token in ["agent", "routine", "key"] {
        let (status, _) = request(&app, "POST", &answer(PROPOSAL), token, friday.clone()).await;
        assert_eq!(status, StatusCode::FORBIDDEN, "{token}");
    }
    for (id, answered, expected) in [
        (
            PROPOSAL,
            json!({"answer": "tell", "text": " "}),
            StatusCode::BAD_REQUEST,
        ),
        (
            PROPOSAL,
            json!({"answer": "tell", "text": "too much"}),
            StatusCode::UNPROCESSABLE_ENTITY,
        ),
        (BOT, friday.clone(), StatusCode::NOT_FOUND),
        (PROPOSAL, friday.clone(), StatusCode::OK),
        (PROPOSAL, json!({"answer": "close"}), StatusCode::CONFLICT),
    ] {
        let (status, _) = request(&app, "POST", &answer(id), "owner", answered.clone()).await;
        assert_eq!(status, expected, "{answered}");
    }
}
