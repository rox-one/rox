use anyhow::Context;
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

/// Parses a batch of `messages` mail bodies on Tokio's blocking pool, in the
/// caller's trace.
///
/// Finding the reply in a mail body and turning it into text takes
/// milliseconds a message. A batch of them run on an async worker holds up
/// every other request and consumer waiting for that worker.
#[tracing::instrument(name = "email.parse_messages", skip(parse), err)]
pub(crate) async fn off_async_workers<T: Send + 'static>(
    messages: usize,
    parse: impl FnOnce() -> T + Send + 'static,
) -> anyhow::Result<T> {
    let permit = Arc::clone(&PARSERS)
        .acquire_owned()
        .instrument(tracing::info_span!("email.wait_for_parser"))
        .await
        .context("the mail parser gate closed")?;
    let span = tracing::info_span!("email.parse_bodies");
    tokio::task::spawn_blocking(move || {
        // Held by the work: a caller that stops waiting does not stop it.
        let _permit = permit;
        span.in_scope(parse)
    })
    .await
    .context("the mail parser failed")
}
