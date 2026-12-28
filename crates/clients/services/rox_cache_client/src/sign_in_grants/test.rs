//! Run against the CI Redis, or set `REDIS_URL` to a private one.
use super::*;

rox_env_var::maybe_env_var! {
    struct RedisUrl;
}

fn cache() -> RoxCache {
    let redis_url = RedisUrl::new();
    let url = redis_url
        .as_ref()
        .and_then(RedisUrl::value)
        .unwrap_or("redis://127.0.0.1:6379");
    RoxCache::new(url)
}

fn fresh_id(label: &str) -> String {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    format!("test-{label}-{nanos}")
}

#[tokio::test]
async fn a_desktop_sign_in_is_taken_once() {
    let (cache, id) = (cache(), fresh_id("desktop"));
    cache.set_desktop_sign_in(&id, "grant").await.unwrap();

    let first = cache.take_desktop_sign_in(&id).await.unwrap();
    assert_eq!(first.as_deref(), Some("grant"));
    assert!(cache.take_desktop_sign_in(&id).await.unwrap().is_none());
}

#[tokio::test]
async fn a_passkey_challenge_is_taken_once_and_is_not_a_desktop_sign_in() {
    let (cache, id) = (cache(), fresh_id("passkey"));
    cache
        .set_passkey_sign_in_challenge(&id, "challenge")
        .await
        .unwrap();
    assert!(cache.take_desktop_sign_in(&id).await.unwrap().is_none());

    let first = cache.take_passkey_sign_in_challenge(&id).await.unwrap();
    assert_eq!(first.as_deref(), Some("challenge"));
    let second = cache.take_passkey_sign_in_challenge(&id).await.unwrap();
    assert!(second.is_none());
}

#[tokio::test]
async fn a_site_sign_in_is_taken_once_and_is_not_a_desktop_sign_in() {
    let (cache, id) = (cache(), fresh_id("site"));
    cache.set_site_sign_in(&id, "grant").await.unwrap();
    assert!(cache.take_desktop_sign_in(&id).await.unwrap().is_none());

    let first = cache.take_site_sign_in(&id).await.unwrap();
    assert_eq!(first.as_deref(), Some("grant"));
    assert!(cache.take_site_sign_in(&id).await.unwrap().is_none());
}
