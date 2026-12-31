use super::*;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};

fn reasons(codes: &[&str]) -> Vec<CancellationReason> {
    codes
        .iter()
        .map(|code| CancellationReason::builder().code(*code).build())
        .collect()
}

#[test]
fn a_failed_condition_names_its_item() {
    assert_eq!(
        cancellation(&reasons(&["None", "ConditionalCheckFailed", "None"])),
        Cancellation::ConditionsFailed(vec![1])
    );
}

/// Files uploaded together collide on their owner's quota row: that is not
/// the owner's limit.
#[test]
fn a_conflicting_write_is_not_a_failed_condition() {
    assert_eq!(
        cancellation(&reasons(&["None", "TransactionConflict", "None"])),
        Cancellation::Contended
    );
}

#[test]
fn a_failed_condition_outweighs_a_conflict() {
    assert_eq!(
        cancellation(&reasons(&["TransactionConflict", "ConditionalCheckFailed"])),
        Cancellation::ConditionsFailed(vec![1])
    );
}

#[test]
fn an_unknown_reason_is_neither() {
    assert_eq!(
        cancellation(&reasons(&["None", "ValidationError"])),
        Cancellation::Other
    );
}

#[test]
fn retries_wait_longer_each_time() {
    assert!(retry_delay(1) >= FIRST_RETRY_DELAY);
    assert!(retry_delay(1) < FIRST_RETRY_DELAY * 2);
    assert!(retry_delay(4) >= FIRST_RETRY_DELAY * 8);
}

/// DynamoDB that refuses the first writes with `codes`, then takes one.
async fn answers_in_turn(codes: Vec<&'static str>) -> (Client, Arc<AtomicUsize>) {
    let asked = Arc::new(AtomicUsize::new(0));
    let seen = Arc::clone(&asked);
    let stand_in = axum::Router::new().fallback(move || {
        let turn = seen.fetch_add(1, Ordering::SeqCst);
        let answer = match codes.get(turn) {
            Some(code) => (
                axum::http::StatusCode::BAD_REQUEST,
                serde_json::json!({
                    "__type": "com.amazonaws.dynamodb.v20120810#TransactionCanceledException",
                    "Message": "Transaction cancelled",
                    "CancellationReasons": [{ "Code": "None" }, { "Code": code }],
                })
                .to_string(),
            ),
            None => (axum::http::StatusCode::OK, "{}".to_owned()),
        };
        async move {
            (
                answer.0,
                [("content-type", "application/x-amz-json-1.0")],
                answer.1,
            )
        }
    });
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move { axum::serve(listener, stand_in).await });
    let config = aws_sdk_dynamodb::Config::builder()
        .behavior_version(aws_sdk_dynamodb::config::BehaviorVersion::latest())
        .region(aws_sdk_dynamodb::config::Region::new("us-east-1"))
        .endpoint_url(format!("http://{address}"))
        .credentials_provider(aws_sdk_dynamodb::config::Credentials::new(
            "test", "test", None, None, "test",
        ))
        .build();
    (Client::from_conf(config), asked)
}

#[tokio::test]
async fn a_conflict_is_retried_until_the_write_lands() {
    let (client, asked) = answers_in_turn(vec!["TransactionConflict", "TransactionConflict"]).await;

    write(&client, Vec::new()).await.unwrap();

    assert_eq!(asked.load(Ordering::SeqCst), 3);
}

#[tokio::test]
async fn a_reached_limit_is_reported_at_once() {
    let (client, asked) = answers_in_turn(vec!["ConditionalCheckFailed"]).await;

    let error = write(&client, Vec::new()).await.unwrap_err();

    assert!(matches!(error, TransactionError::ConditionsFailed(items) if items == [1]));
    assert_eq!(asked.load(Ordering::SeqCst), 1);
}
