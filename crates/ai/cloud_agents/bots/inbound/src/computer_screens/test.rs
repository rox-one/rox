use std::sync::{Arc, Mutex};

use async_trait::async_trait;
use axum::{body::Body, http::Request};
use bots_core::{
    browser_access::{BrowserAccess, RoxHosts},
    browser_screens::ScreenAddress,
    computer_screens::{BotComputerSession, BotComputerState, ComputerControl},
};
use chrono::DateTime;
use serde_json::{Value, json};
use tower::ServiceExt;

use super::*;
use crate::browser_access::test::{Accounts, BOT, OneBot};

const LINK: &str = "https://screen.example/#password=secret";
const COMPUTER: Uuid = Uuid::from_u128(0xc1);

/// One computer, whose bot works. It keeps what was asked of it.
#[derive(Default)]
struct OneComputer(Mutex<Vec<&'static str>>);

impl OneComputer {
    fn note(&self, computer: Uuid, what: &'static str) -> Result<(), ComputerScreenError> {
        if computer != COMPUTER {
            return Err(ComputerScreenError::NotFound);
        }
        self.0.lock().unwrap().push(what);
        Ok(())
    }
}

#[async_trait]
impl ComputerControl for OneComputer {
    async fn current(&self, _: BotId) -> Result<Option<BotComputerSession>, ComputerScreenError> {
        Ok(Some(BotComputerSession {
            id: COMPUTER,
            opened_at: DateTime::UNIX_EPOCH,
            closes_at: DateTime::UNIX_EPOCH,
            state: BotComputerState::Working,
        }))
    }

    async fn screen(
        &self,
        _: BotId,
        computer: Uuid,
        mode: BotComputerScreenMode,
    ) -> Result<ScreenAddress, ComputerScreenError> {
        if mode == BotComputerScreenMode::Control {
            return Err(ComputerScreenError::NotTaken);
        }
        self.note(computer, "screen")?;
        Ok(ScreenAddress::new(LINK.to_owned()))
    }

    async fn take_over(&self, _: BotId, computer: Uuid) -> Result<(), ComputerScreenError> {
        self.note(computer, "takeover")
    }

    async fn hand_back(&self, _: BotId, computer: Uuid) -> Result<(), ComputerScreenError> {
        self.note(computer, "handback")
    }

    async fn close(&self, _: BotId, computer: Uuid) -> Result<(), ComputerScreenError> {
        self.note(computer, "close")
    }
}

/// The status, the cache header and the body of an answer.
async fn send(
    control: Option<Arc<dyn ComputerControl>>,
    token: &str,
    method: &str,
    path: &str,
    body: Value,
) -> (StatusCode, Option<String>, Value) {
    let access = Arc::new(BrowserAccess::new(
        OneBot::default(),
        RoxHosts::new(["rox.example".to_owned()]),
    ));
    let app: Router = computer_screens_router(ComputerScreensRouterState::new(
        Arc::new(ComputerScreens::new(access, control)),
        RoxAuthorizationState::new(Arc::new(Accounts)),
    ));
    let request = Request::builder()
        .method(method)
        .uri(format!("/bots/{BOT}/computer{path}"))
        .header("authorization", format!("Bearer {token}"))
        .header("content-type", "application/json")
        .body(Body::from(body.to_string()))
        .unwrap();
    let response = app.oneshot(request).await.unwrap();
    let cache = response
        .headers()
        .get(header::CACHE_CONTROL)
        .map(|value| value.to_str().unwrap().to_owned());
    let status = response.status();
    let bytes = axum::body::to_bytes(response.into_body(), usize::MAX)
        .await
        .unwrap();
    let body = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    (status, cache, body)
}

#[tokio::test]
async fn only_the_owner_in_person_gets_the_screen_takes_over_and_hands_back() {
    for (what, body, done) in [
        ("screen", json!({ "mode": "view" }), StatusCode::OK),
        ("takeover", Value::Null, StatusCode::NO_CONTENT),
        ("handback", Value::Null, StatusCode::NO_CONTENT),
    ] {
        for (token, expected) in [
            ("person", done),
            ("agent", StatusCode::FORBIDDEN),
            ("key", StatusCode::FORBIDDEN),
            ("stranger", StatusCode::NOT_FOUND),
        ] {
            let computer = Arc::new(OneComputer::default());
            let path = format!("/sessions/{COMPUTER}/{what}");
            let (status, ..) =
                send(Some(computer.clone()), token, "POST", &path, body.clone()).await;
            assert_eq!(status, expected, "{what} as {token}");
            let asked = computer.0.lock().unwrap().len();
            assert_eq!(asked, usize::from(token == "person"), "{what} as {token}");
        }
    }
}

#[tokio::test]
async fn a_screen_link_is_never_cached_and_control_takes_a_takeover() {
    let computer: Arc<dyn ComputerControl> = Arc::new(OneComputer::default());
    let path = format!("/sessions/{COMPUTER}/screen");
    let look = json!({ "mode": "view" });
    let (_, cache, body) = send(Some(computer.clone()), "person", "POST", &path, look).await;
    assert_eq!(body, json!({ "url": LINK }));
    assert_eq!(cache.as_deref(), Some("no-store"));

    let control = json!({ "mode": "control" });
    let (status, ..) = send(Some(computer), "person", "POST", &path, control).await;
    assert_eq!(status, StatusCode::CONFLICT);
}

#[tokio::test]
async fn a_program_sees_the_computer_and_turns_it_off() {
    let computer: Arc<dyn ComputerControl> = Arc::new(OneComputer::default());
    let (.., seen) = send(Some(computer.clone()), "agent", "GET", "", Value::Null).await;
    assert_eq!(
        seen,
        json!({
            "available": true,
            "session": {
                "id": COMPUTER,
                "openedAt": "1970-01-01T00:00:00Z",
                "closesAt": "1970-01-01T00:00:00Z",
                "state": "working",
            },
        })
    );
    for (token, id, expected) in [
        ("agent", COMPUTER, StatusCode::NO_CONTENT),
        ("agent", Uuid::from_u128(0xc2), StatusCode::NOT_FOUND),
        ("stranger", COMPUTER, StatusCode::NOT_FOUND),
    ] {
        let path = format!("/sessions/{id}");
        let (status, ..) = send(Some(computer.clone()), token, "DELETE", &path, Value::Null).await;
        assert_eq!(status, expected, "{id} as {token}");
    }
}

#[tokio::test]
async fn without_a_host_no_computer_is_available() {
    let (.., seen) = send(None, "person", "GET", "", Value::Null).await;
    assert_eq!(seen, json!({ "available": false, "session": null }));
    let path = format!("/sessions/{COMPUTER}/takeover");
    let (status, ..) = send(None, "person", "POST", &path, Value::Null).await;
    assert_eq!(status, StatusCode::NOT_FOUND);
}
