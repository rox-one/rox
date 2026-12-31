use anyhow::Context as _;
use aws_sdk_dynamodb::Client;
use aws_sdk_dynamodb::error::SdkError;
use aws_sdk_dynamodb::operation::transact_write_items::TransactWriteItemsError;
use aws_sdk_dynamodb::types::{CancellationReason, TransactWriteItem};
use std::time::Duration;

const MAX_ATTEMPTS: u32 = 8;
const FIRST_RETRY_DELAY: Duration = Duration::from_millis(20);

/// Why a transaction wrote nothing.
#[derive(Debug)]
pub(super) enum TransactionError {
    /// The conditions of the items at these positions did not hold.
    ConditionsFailed(Vec<usize>),
    Other(anyhow::Error),
}

#[derive(Debug, PartialEq)]
enum Cancellation {
    ConditionsFailed(Vec<usize>),
    /// Another write of the same rows was in flight: several files uploaded
    /// at once all count toward their owner's one quota row.
    Contended,
    Other,
}

fn cancellation(reasons: &[CancellationReason]) -> Cancellation {
    let failed: Vec<usize> = reasons
        .iter()
        .enumerate()
        .filter(|(_, reason)| reason.code() == Some("ConditionalCheckFailed"))
        .map(|(index, _)| index)
        .collect();
    if !failed.is_empty() {
        return Cancellation::ConditionsFailed(failed);
    }
    let contended = reasons.iter().any(|reason| {
        matches!(
            reason.code(),
            Some("TransactionConflict" | "ThrottlingError" | "ProvisionedThroughputExceeded")
        )
    });
    if contended {
        Cancellation::Contended
    } else {
        Cancellation::Other
    }
}

/// Writes all of `items` or none, retrying while another transaction holds
/// one of their rows.
pub(super) async fn write(
    client: &Client,
    items: Vec<TransactWriteItem>,
) -> Result<(), TransactionError> {
    let mut attempt = 1;
    loop {
        let error = match client
            .transact_write_items()
            .set_transact_items(Some(items.clone()))
            .send()
            .await
        {
            Ok(_) => return Ok(()),
            Err(error) => error,
        };
        match cancellation_of(&error) {
            Some(Cancellation::ConditionsFailed(failed)) => {
                return Err(TransactionError::ConditionsFailed(failed));
            }
            Some(Cancellation::Contended) if attempt < MAX_ATTEMPTS => {
                tokio::time::sleep(retry_delay(attempt)).await;
                attempt += 1;
            }
            _ => {
                return Err(TransactionError::Other(
                    Err::<(), _>(error)
                        .context("could not write the DynamoDB transaction")
                        .unwrap_err(),
                ));
            }
        }
    }
}

fn cancellation_of(error: &SdkError<TransactWriteItemsError>) -> Option<Cancellation> {
    match error.as_service_error()? {
        TransactWriteItemsError::TransactionCanceledException(canceled) => {
            Some(cancellation(canceled.cancellation_reasons()))
        }
        TransactWriteItemsError::TransactionInProgressException(_) => Some(Cancellation::Contended),
        _ => None,
    }
}

/// Doubles per attempt, with up to as much again at random, so that writers
/// that collided do not collide again.
fn retry_delay(attempt: u32) -> Duration {
    let delay = FIRST_RETRY_DELAY * 2_u32.pow(attempt.saturating_sub(1).min(5));
    let random = uuid::Uuid::new_v4().as_bytes()[0];
    delay + delay * u32::from(random) / 256
}

#[cfg(test)]
mod test;
