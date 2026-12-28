//! What the jobs' tests share.

use std::{
    sync::Mutex,
    time::{Duration, Instant},
};

use chrono::{DateTime, Utc};
use rox_event_broker_core::{EventBrokerError, RoxEvent, RoxEventBroker};
use sqlx::PgPool;
use tokio::task::JoinHandle;

use crate::domain::{Bounds, Due};

/// The time every test runs at. Its trash cutoff is 2026-02-01.
pub fn bounds(limit: u32) -> Bounds {
    Bounds {
        now: "2026-03-03T00:00:00Z".parse().unwrap(),
        limit,
        list: 100,
        stop_at: Instant::now() + Duration::from_secs(60),
    }
}

/// The ids a job lists as due.
pub fn ids(due: &Due) -> Vec<&str> {
    due.oldest.iter().map(|item| item.id.as_str()).collect()
}

pub fn at(time: &str) -> DateTime<Utc> {
    time.parse().unwrap()
}

/// One text column of a query, for reading back what a table still holds.
pub async fn column(pool: &PgPool, query: &'static str) -> Vec<String> {
    sqlx::query_scalar(query).fetch_all(pool).await.unwrap()
}

/// Records event keys, and refuses the ones named in `refuse`.
#[derive(Default)]
pub struct FakeEventBroker {
    pub refuse: Vec<&'static str>,
    pub published: Mutex<Vec<String>>,
}

impl FakeEventBroker {
    pub fn published(&self) -> Vec<String> {
        self.published.lock().unwrap().clone()
    }
}

impl RoxEventBroker for FakeEventBroker {
    fn send_event<E: RoxEvent + ?Sized>(
        &self,
        event: &E,
    ) -> Result<JoinHandle<Result<(), EventBrokerError>>, EventBrokerError> {
        let key = event.key().to_string();
        if self.refuse.contains(&key.as_str()) {
            return Ok(tokio::spawn(async {
                Err(EventBrokerError::Publish("refused".to_string()))
            }));
        }
        self.published.lock().unwrap().push(key);
        Ok(tokio::spawn(async { Ok(()) }))
    }
}
