//! Opening a thread reads its bodies away from the async worker, which other
//! requests are waiting for.

use super::*;
use entity_access_core::models::{EntityAccessReceipt, EntityType};
use std::pin::Pin;
use std::time::Duration;

const THREAD: &str = "33333333-3333-3333-3333-333333333333";

fn receipt() -> EntityAccessReceipt<entity_access_core::models::ViewAccessLevel> {
    EntityAccessReceipt::dangerously_assert_authenticated_user(
        RoxUserIdStr::try_from_email("reader@example.com").unwrap(),
        THREAD,
        EntityType::EmailThread,
    )
}

/// How many messages each read of the thread returns, by the name of the read.
type Reads<'a> = Vec<(&'static str, Pin<Box<dyn Future<Output = usize> + 'a>>)>;

macro_rules! reads {
    ($service:expr) => {{
        let service = $service;
        let reads: Reads<'_> = vec![
            (
                "messages",
                Box::pin(async move {
                    let thread = service.get_thread_with_messages_impl(receipt(), 0, 10);
                    thread.await.unwrap().unwrap().messages.len()
                }),
            ),
            (
                "parsed",
                Box::pin(async move {
                    let thread = service.get_thread_parsed_impl(receipt(), 0, 10);
                    thread.await.unwrap().unwrap().messages.len()
                }),
            ),
            (
                "latest parsed",
                Box::pin(async move {
                    let latest = service.get_latest_messages_parsed_impl(vec![receipt()]);
                    latest.await.unwrap().len()
                }),
            ),
            (
                "latest full",
                Box::pin(async move {
                    let latest = service.get_latest_messages_full_impl(vec![receipt()]);
                    latest.await.unwrap().len()
                }),
            ),
        ];
        reads
    }};
}

/// The blocking pool's only thread is taken, so a read that finishes parsed on
/// the async worker.
async fn reads_wait_for_the_blocking_pool(pool: Pool<Postgres>) {
    let service = super::thread_unread::service(pool);
    // Opens the connections, which may need the blocking pool themselves.
    for (name, read) in reads!(&service) {
        assert!(read.await > 0, "{name} finds the thread's mail");
    }

    let (release, taken) = std::sync::mpsc::channel::<()>();
    let holder = tokio::task::spawn_blocking(move || taken.recv());
    let mut waiting = reads!(&service);
    for (name, read) in &mut waiting {
        let early = tokio::time::timeout(Duration::from_millis(500), read).await;
        assert!(early.is_err(), "{name} parsed on the async worker");
    }

    drop(release);
    assert!(holder.await.unwrap().is_err());
    for (name, read) in waiting {
        assert!(read.await > 0, "{name} finishes once a thread is free");
    }
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../../../fixtures",
        scripts("email_thread_labels", "email_thread_unread")
    )
)]
async fn opening_a_thread_parses_off_the_async_worker(pool: Pool<Postgres>) {
    let options = (*pool.connect_options()).clone();
    let test = std::thread::spawn(move || {
        tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .max_blocking_threads(1)
            .build()
            .unwrap()
            .block_on(async {
                let pool = PgPool::connect_with(options).await.unwrap();
                reads_wait_for_the_blocking_pool(pool.clone()).await;
                pool.close().await;
            });
    });
    test.join().unwrap();
}
