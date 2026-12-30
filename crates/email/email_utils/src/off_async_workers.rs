//! Parses mail away from the threads that serve requests, a limited number of
//! batches at a time in the whole process.

use std::sync::{Arc, LazyLock};
use tokio::sync::Semaphore;
use tracing::Instrument;

#[cfg(test)]
mod test;

/// As many batches parse at once as Tokio has async workers by default. The
/// blocking pool alone would start hundreds, and one hostile body can take
/// over 100 MB while it is parsed.
static PARSERS: LazyLock<Arc<Semaphore>> =
    LazyLock::new(|| Arc::new(Semaphore::new(parser_count())));

fn parser_count() -> usize {
    std::thread::available_parallelism().map_or(1, usize::from)
}

/// The parser gave no result. It leaves out why, as a panic can quote the mail.
#[derive(Debug, thiserror::Error)]
#[error("the mail parser stopped before it finished")]
pub struct ParserStopped;

/// Parses a batch of `messages` mail bodies on Tokio's blocking pool, in the
/// caller's trace.
///
/// Finding the reply in a mail body and turning it into text takes
/// milliseconds a message. A batch of them run on an async worker holds up
/// every other request and consumer waiting for that worker.
///
/// Give back database connections first: the batch may wait for a place.
#[tracing::instrument(name = "email.parse_messages", skip(parse), err)]
pub async fn off_async_workers<T: Send + 'static>(
    messages: usize,
    parse: impl FnOnce() -> T + Send + 'static,
) -> Result<T, ParserStopped> {
    // Nothing to parse is no reason to wait for those who parse.
    if messages == 0 {
        return Ok(parse());
    }
    let permit = Arc::clone(&PARSERS)
        .acquire_owned()
        .instrument(tracing::info_span!("email.wait_for_parser"))
        .await
        .map_err(|_| ParserStopped)?;
    let span = tracing::info_span!("email.parse_bodies");
    let (parsed, _span) = tokio::task::spawn_blocking(move || {
        // Held by the work: a caller that stops waiting does not stop it.
        let _permit = permit;
        let parsed = span.in_scope(parse);
        // Closed by the caller: this thread does not know a subscriber set for
        // the caller's thread alone, and the caller's spans would stay open.
        (parsed, span)
    })
    .await
    .map_err(|_| ParserStopped)?;
    Ok(parsed)
}
