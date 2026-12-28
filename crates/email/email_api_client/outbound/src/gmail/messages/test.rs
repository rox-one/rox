use super::*;

/// A permanent failure would delete the queue message, and the mail with it.
#[tokio::test]
async fn mail_that_stops_the_parser_is_delivered_again() {
    let result = convert(1, || -> Result<(), EmailApiError> {
        panic!("a parser gave up")
    })
    .await;

    assert!(result.unwrap_err().is_transient());
}
