use std::collections::HashMap;
use std::sync::Mutex;

use rate_limit_core::RateLimitExceeded;
use tokio::time::Instant;

use super::*;

/// Windows that end by the paused clock of a test.
#[derive(Default)]
struct Windows(Mutex<HashMap<String, (u64, Instant)>>);

impl RateBudgetPort for Windows {
    async fn spend(
        &self,
        key: RateLimitKey,
        config: RateLimitConfig,
        amount: u64,
    ) -> Result<Result<u64, RateLimitExceeded>, rootcause::Report> {
        let mut windows = self.0.lock().unwrap();
        let now = Instant::now();
        let window = windows
            .entry(key.to_hex_string())
            .or_insert((0, now + config.window));
        if window.1 <= now {
            *window = (0, now + config.window);
        }
        if window.0 + amount > config.max_count {
            return Ok(Err(RateLimitExceeded {
                current_count: window.0,
                max_count: config.max_count,
                retry_after: window.1 - now,
            }));
        }
        window.0 += amount;
        Ok(Ok(window.0))
    }
}

const NOW: Duration = Duration::ZERO;

#[tokio::test(start_paused = true)]
async fn requests_queue_for_the_minute() {
    let budget = SharedBudget(Windows::default());
    let started = Instant::now();
    assert!(budget.take(Share::Looks, 6_000, NOW).await.unwrap());
    assert!(
        !budget.take(Share::Profiles, 6_000, NOW).await.unwrap(),
        "both share the minute"
    );
    let patience = Duration::from_secs(90);
    assert!(budget.take(Share::Profiles, 6_000, patience).await.unwrap());
    assert!(started.elapsed() >= MINUTE);
}

#[tokio::test(start_paused = true)]
async fn neither_uses_up_the_day_of_the_other() {
    let budget = SharedBudget(Windows::default());
    let patience = Duration::from_secs(90);
    for _ in 0..Share::Looks.day_tokens() / MINUTE_TOKENS {
        assert!(
            budget
                .take(Share::Looks, MINUTE_TOKENS, patience)
                .await
                .unwrap()
        );
    }
    assert!(!budget.has_room(Share::Looks, LEAST).await.unwrap());
    assert!(!budget.take(Share::Looks, LEAST, patience).await.unwrap());
    assert!(budget.has_room(Share::Profiles, LEAST).await.unwrap());
    assert!(budget.take(Share::Profiles, LEAST, patience).await.unwrap());

    tokio::time::advance(DAY).await;
    assert!(budget.has_room(Share::Looks, LEAST).await.unwrap());
}

#[tokio::test(start_paused = true)]
async fn small_requests_stay_under_the_daily_number_of_requests() {
    let budget = SharedBudget(Windows::default());
    let mut taken = 0;
    for share in [Share::Looks, Share::Profiles] {
        while budget.take(share, 1, MINUTE * 2).await.unwrap() {
            taken += 1;
        }
    }
    assert_eq!(taken, 100);
}

#[tokio::test(start_paused = true)]
async fn one_larger_than_the_minute_gets_a_whole_one() {
    let budget = SharedBudget(Windows::default());
    assert!(budget.take(Share::Profiles, 20_000, NOW).await.unwrap());
    assert!(!budget.take(Share::Looks, LEAST, NOW).await.unwrap());
}

#[test]
fn text_is_cut_to_about_its_tokens() {
    let mail = "Привет! Посмотришь договор до пятницы? The draft is attached. ".repeat(50);
    let short = cut(&mail, 100);
    assert!(mail.starts_with(short));
    assert!(
        (95..=100).contains(&estimated(short)),
        "{}",
        estimated(short)
    );
    assert_eq!(cut("Hi", 100), "Hi");
    assert_eq!(cut("Hi", 0), "");
}
