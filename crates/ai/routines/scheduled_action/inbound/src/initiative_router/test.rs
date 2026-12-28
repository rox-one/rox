use std::sync::{Arc, Mutex};

use axum::body::Body;
use axum::http::{Request, StatusCode, header};
use chrono::{DateTime, NaiveDate, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use scheduled_action_core::initiative::settings::InitiativePlan;
use scheduled_action_core::initiative::{InitiativeBot, InitiativeStore};
use serde_json::{Value, json};
use tower::ServiceExt;

use super::*;
use crate::axum_router::test::{FakeAuth, request};

const BOT: Uuid = Uuid::from_u128(7);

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

    async fn proposed(&self, _: BotId, _: &str, _: DateTime<Utc>) -> anyhow::Result<()> {
        unimplemented!()
    }
}

fn app(store: &Arc<Store>) -> Router {
    initiative_router(InitiativeRouterState {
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
