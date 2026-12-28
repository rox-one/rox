use super::{off_async_workers, parser_count};
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc;
use std::time::Duration;

/// The runtime has one worker, so it can only send if the work left it free.
#[tokio::test]
async fn the_async_worker_stays_free_while_the_work_runs() {
    let (send, receive) = mpsc::channel();
    let work = off_async_workers(1, move || receive.recv_timeout(Duration::from_secs(10)));

    let (received, ()) = tokio::join!(work, async move {
        tokio::task::yield_now().await;
        send.send("free").expect("the work is waiting");
    });

    assert_eq!(received.expect("the work ran"), Ok("free"));
}

/// A place lost with each panic would leave none for the last batch.
#[tokio::test]
async fn work_that_panics_is_an_error_and_gives_its_place_back() {
    for _ in 0..parser_count() {
        let result = off_async_workers(1, || -> u8 { panic!("a parser gave up") }).await;
        assert!(result.is_err());
    }

    let next = tokio::time::timeout(Duration::from_secs(10), off_async_workers(1, || 7)).await;

    assert_eq!(next.expect("a place is free").expect("the work ran"), 7);
}

#[tokio::test]
async fn batches_past_the_parser_count_wait_for_a_place() {
    let running = Arc::new(AtomicUsize::new(0));
    let most = Arc::new(AtomicUsize::new(0));

    let batches = (0..parser_count() * 4).map(|_| {
        let (running, most) = (Arc::clone(&running), Arc::clone(&most));
        off_async_workers(1, move || {
            let now = running.fetch_add(1, Ordering::SeqCst) + 1;
            most.fetch_max(now, Ordering::SeqCst);
            std::thread::sleep(Duration::from_millis(20));
            running.fetch_sub(1, Ordering::SeqCst);
        })
    });
    let done = futures::future::join_all(batches).await;

    assert!(done.iter().all(Result::is_ok));
    assert!(most.load(Ordering::SeqCst) <= parser_count());
}

/// The places are all taken by work that waits for the empty batch.
#[tokio::test]
async fn an_empty_batch_does_not_wait_for_a_place() {
    let (done, waiting) = mpsc::channel::<()>();
    let waiting = Arc::new(std::sync::Mutex::new(waiting));
    let busy = (0..parser_count()).map(|_| {
        let waiting = Arc::clone(&waiting);
        off_async_workers(1, move || {
            let _ = waiting
                .lock()
                .expect("no holder panics")
                .recv_timeout(Duration::from_secs(10));
        })
    });

    let (_, empty) = tokio::join!(futures::future::join_all(busy), async move {
        tokio::task::yield_now().await;
        let empty = tokio::time::timeout(Duration::from_secs(5), off_async_workers(0, || 7)).await;
        drop(done);
        empty
    });

    assert_eq!(empty.expect("it did not wait").expect("it ran"), 7);
}
