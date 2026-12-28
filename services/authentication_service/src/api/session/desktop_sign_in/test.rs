//! Runs against the CI Redis, or set `REDIS_URL` to a private one.
use super::*;
use std::sync::Arc;

rox_env_var::maybe_env_var! {
    struct RedisUrl;
}

/// The verifier and challenge of RFC 7636, Appendix B.
const VERIFIER: &str = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE: &str = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const EMAIL: &str = "owner@example.com";
const NEW_ACCESS_TOKEN: &str = "fake-new-access-token";
const NEW_REFRESH_TOKEN: &str = "fake-new-refresh-token";

fn cache() -> RoxCache {
    let redis_url = RedisUrl::new();
    let url = redis_url
        .as_ref()
        .and_then(RedisUrl::value)
        .unwrap_or("redis://127.0.0.1:6379");
    RoxCache::new(url)
}

async fn issued(cache: &RoxCache) -> String {
    let grant = Grant {
        email: EMAIL.into(),
        code_challenge: CHALLENGE.into(),
    };
    issue_code(cache, &grant).await.unwrap()
}

fn request(code: &str, verifier: &str) -> DesktopSignInTokenRequest {
    DesktopSignInTokenRequest {
        code: code.into(),
        code_verifier: verifier.into(),
    }
}

async fn starts(email: &str) -> Result<UserTokensResponse, NewSessionError> {
    assert_eq!(email, EMAIL);
    Ok(UserTokensResponse {
        access_token: NEW_ACCESS_TOKEN.into(),
        refresh_token: NEW_REFRESH_TOKEN.into(),
    })
}

async fn never_starts(_email: &str) -> Result<UserTokensResponse, NewSessionError> {
    panic!("a session was started without a valid code and secret")
}

async fn account_closed(_email: &str) -> Result<UserTokensResponse, NewSessionError> {
    Err(NewSessionError::AccountInactive)
}

#[test]
fn a_challenge_is_a_sha256_in_base64url() {
    assert!(CodeChallenge::parse(CHALLENGE) == CodeChallenge::answered_by(VERIFIER));
    for malformed in ["", "short", &CHALLENGE[1..], &format!("{CHALLENGE}=")] {
        assert!(CodeChallenge::parse(malformed).is_none(), "{malformed}");
    }
}

#[test]
fn a_verifier_is_43_to_128_unreserved_characters() {
    assert!(CodeChallenge::answered_by(&"a".repeat(43)).is_some());
    assert!(CodeChallenge::answered_by(&"a".repeat(128)).is_some());
    for malformed in ["a".repeat(42), "a".repeat(129), " ".repeat(43)] {
        assert!(CodeChallenge::answered_by(&malformed).is_none());
    }
}

#[tokio::test]
async fn a_code_and_its_secret_sign_in_once() {
    let cache = cache();
    let code = issued(&cache).await;

    let tokens = redeem(&cache, &request(&code, VERIFIER), starts)
        .await
        .unwrap();
    assert_eq!(tokens.access_token, NEW_ACCESS_TOKEN);
    assert_eq!(tokens.refresh_token, NEW_REFRESH_TOKEN);

    let replayed = redeem(&cache, &request(&code, VERIFIER), never_starts).await;
    assert!(matches!(replayed, Err(RedeemError::Invalid)));
}

#[tokio::test]
async fn a_wrong_secret_is_refused_and_spends_the_code() {
    let cache = cache();
    let code = issued(&cache).await;

    let wrong = redeem(&cache, &request(&code, &"a".repeat(43)), never_starts).await;
    assert!(matches!(wrong, Err(RedeemError::Invalid)));

    let right = redeem(&cache, &request(&code, VERIFIER), never_starts).await;
    assert!(matches!(right, Err(RedeemError::Invalid)));
}

#[tokio::test]
async fn an_unknown_code_is_refused() {
    let unknown = generate_session_code();
    let refused = redeem(&cache(), &request(&unknown, VERIFIER), never_starts).await;
    assert!(matches!(refused, Err(RedeemError::Invalid)));
}

#[tokio::test]
async fn an_inactive_account_gets_no_session() {
    let cache = cache();
    let code = issued(&cache).await;

    let refused = redeem(&cache, &request(&code, VERIFIER), account_closed)
        .await
        .err()
        .unwrap();
    assert_eq!(refused.into_response().status(), StatusCode::FORBIDDEN);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 8)]
async fn concurrent_redemptions_yield_exactly_one_session() {
    const CONTENDERS: usize = 32;
    let cache = cache();
    let code = issued(&cache).await;

    let barrier = Arc::new(tokio::sync::Barrier::new(CONTENDERS));
    let tasks: Vec<_> = (0..CONTENDERS)
        .map(|_| {
            let (cache, code, barrier) = (cache.clone(), code.clone(), barrier.clone());
            tokio::spawn(async move {
                barrier.wait().await;
                redeem(&cache, &request(&code, VERIFIER), starts).await
            })
        })
        .collect();

    let mut sessions = 0;
    for task in tasks {
        match task.await.unwrap() {
            Ok(_) => sessions += 1,
            Err(RedeemError::Invalid) => {}
            Err(other) => panic!("unexpected failure: {other:?}"),
        }
    }
    assert_eq!(sessions, 1);
}

#[tokio::test]
async fn the_cache_holds_no_usable_code() {
    let cache = cache();
    let code = issued(&cache).await;
    assert!(cache.take_desktop_sign_in(&code).await.unwrap().is_none());
}

#[tokio::test(flavor = "current_thread")]
async fn telemetry_carries_no_code_secret_token_or_email() {
    async fn every_outcome(cache: &RoxCache, codes: &[String; 3]) {
        let _ = redeem(cache, &request(&codes[0], VERIFIER), starts).await;
        let _ = redeem(cache, &request(&codes[0], VERIFIER), starts).await;
        let _ = redeem(cache, &request(&codes[1], "wrong-secret"), starts).await;
        let _ = redeem(cache, &request(&codes[2], VERIFIER), account_closed).await;
    }
    async fn codes(cache: &RoxCache) -> [String; 3] {
        [
            issued(cache).await,
            issued(cache).await,
            issued(cache).await,
        ]
    }
    let cache = cache();
    let (warm_up, codes) = (codes(&cache).await, codes(&cache).await);

    let (traces, _guard) = crate::api::trace_capture::capture_traces();
    every_outcome(&cache, &warm_up).await;
    traces.rearm();
    every_outcome(&cache, &codes).await;
    let text = traces.text();

    for outcome in [
        "signed_in",
        "unknown_code",
        "wrong_secret",
        "session_failed",
    ] {
        assert!(
            text.contains(&format!("outcome=\"{outcome}\"")),
            "missing {outcome}: {text}"
        );
    }
    for secret in codes.iter().map(String::as_str).chain([
        VERIFIER,
        "wrong-secret",
        CHALLENGE,
        EMAIL,
        NEW_ACCESS_TOKEN,
        NEW_REFRESH_TOKEN,
    ]) {
        assert!(!text.contains(secret), "{secret} reached telemetry: {text}");
    }
}

#[test]
fn a_code_is_issued_only_for_the_account_the_page_named() {
    assert!(names_account(
        "macro|owner@example.com",
        "macro|Owner@example.com"
    ));
    assert!(!names_account(
        "macro|other@example.com",
        "macro|owner@example.com"
    ));
    assert!(!names_account("", "macro|owner@example.com"));
}
