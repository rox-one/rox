//! Runs against the CI Redis, or set `REDIS_URL` to a private one.
use super::*;
use http_body_util::BodyExt;

rox_env_var::maybe_env_var! {
    struct RedisUrl;
}

/// The verifier and challenge of RFC 7636, Appendix B.
const VERIFIER: &str = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE: &str = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";
const EMAIL: &str = "owner@example.com";
const USER_ID: &str = "macro|owner@example.com";
const NAME: &str = "Private Name";

fn cache() -> RoxCache {
    let redis_url = RedisUrl::new();
    let url = redis_url
        .as_ref()
        .and_then(RedisUrl::value)
        .unwrap_or("redis://127.0.0.1:6379");
    RoxCache::new(url)
}

async fn issued(cache: &RoxCache, site: Site) -> String {
    let grant = Grant {
        site,
        user_id: USER_ID.into(),
        email: EMAIL.into(),
        code_challenge: CHALLENGE.into(),
    };
    issue_code(cache, &grant).await.unwrap()
}

fn request(client: Site, code: &str, verifier: &str) -> SiteSignInTokenRequest {
    SiteSignInTokenRequest {
        client,
        code: code.into(),
        code_verifier: verifier.into(),
    }
}

fn visitor() -> SiteVisitor {
    SiteVisitor {
        id: "visitor".into(),
        username: Some("owner".into()),
        name: NAME.into(),
        email: None,
    }
}

async fn describes(grant: &Grant) -> Result<SiteVisitor, RedeemError> {
    assert_eq!(
        (grant.user_id.as_str(), grant.email.as_str()),
        (USER_ID, EMAIL)
    );
    Ok(visitor())
}

async fn never_describes(_grant: &Grant) -> Result<SiteVisitor, RedeemError> {
    panic!("a visitor was described without a valid code and secret")
}

async fn account_closed(_grant: &Grant) -> Result<SiteVisitor, RedeemError> {
    Err(RedeemError::AccountInactive)
}

fn from_origin(origin: &'static str) -> HeaderMap {
    HeaderMap::from_iter([(header::ORIGIN, HeaderValue::from_static(origin))])
}

#[tokio::test]
async fn a_code_and_its_secret_tell_who_the_visitor_is_once() {
    let cache = cache();
    let code = issued(&cache, Site::Media).await;
    let request = request(Site::Media, &code, VERIFIER);

    assert_eq!(
        redeem(&cache, &request, describes).await.unwrap(),
        visitor()
    );
    let replayed = redeem(&cache, &request, never_describes).await;
    assert!(matches!(replayed, Err(RedeemError::Invalid)));
}

#[tokio::test]
async fn a_wrong_secret_or_another_site_is_refused_and_spends_the_code() {
    let cache = cache();
    for (site, verifier) in [
        (Site::Media, "a".repeat(43)),
        (Site::Ventures, VERIFIER.to_owned()),
    ] {
        let code = issued(&cache, Site::Media).await;
        let wrong = redeem(&cache, &request(site, &code, &verifier), never_describes).await;
        assert!(matches!(wrong, Err(RedeemError::Invalid)), "{site:?}");

        let right = request(Site::Media, &code, VERIFIER);
        let spent = redeem(&cache, &right, never_describes).await;
        assert!(matches!(spent, Err(RedeemError::Invalid)), "{site:?}");
    }
}

#[tokio::test]
async fn a_desktop_code_does_not_work_for_a_site() {
    let cache = cache();
    let code = generate_session_code();
    cache
        .set_desktop_sign_in(&code_hash(&code), "{}")
        .await
        .unwrap();
    let refused = redeem(
        &cache,
        &request(Site::Media, &code, VERIFIER),
        never_describes,
    )
    .await;
    assert!(matches!(refused, Err(RedeemError::Invalid)));
}

#[sqlx::test(migrator = "rox_db_migrator::ROX_DB_MIGRATIONS")]
async fn an_open_account_shows_its_names_and_never_its_sign_in_address(db: PgPool) {
    let id = Uuid::now_v7();
    for (query, value) in [
        (
            "INSERT INTO accounts (id, status) VALUES ($1, $2)",
            "active",
        ),
        (
            "INSERT INTO account_user_links (account_id, user_profile_id, is_primary)
             VALUES ($1, $2, TRUE)",
            USER_ID,
        ),
        (
            "INSERT INTO handles (normalized, owner_kind, account_id, state)
             VALUES ($2, 'account', $1, 'active')",
            "tester",
        ),
    ] {
        sqlx::query(query)
            .bind(id)
            .bind(value)
            .execute(&db)
            .await
            .unwrap();
    }

    assert_eq!(active_account(&db, EMAIL).await.unwrap(), id);
    let names = shown_names(&db, id, USER_ID).await.unwrap();
    assert_eq!(names.handle.as_deref(), Some("tester"));
    assert_eq!(names.display_name, "tester");

    for status in ["suspended", "closed"] {
        sqlx::query("UPDATE accounts SET status = $1")
            .bind(status)
            .execute(&db)
            .await
            .unwrap();
        let refused = active_account(&db, EMAIL).await;
        assert!(
            matches!(refused, Err(RedeemError::AccountInactive)),
            "{status}"
        );
    }
    let unknown = active_account(&db, "nobody@example.com").await;
    assert!(matches!(unknown, Err(RedeemError::AccountInactive)));
}

#[test]
fn an_unlisted_site_cannot_ask() {
    assert!(serde_json::from_str::<Site>("\"media\"").is_ok());
    for unlisted in ["\"evil\"", "\"Media\"", "\"\""] {
        assert!(serde_json::from_str::<Site>(unlisted).is_err());
    }
}

#[test]
fn a_site_has_its_own_id_for_an_account() {
    let (one, other) = (Uuid::from_u128(1), Uuid::from_u128(2));
    let ids: std::collections::HashSet<_> = Site::iter()
        .flat_map(|site| [site.visitor_id(one), site.visitor_id(other)])
        .collect();
    assert_eq!(ids.len(), Site::iter().count() * 2);
    assert_eq!(Site::Media.visitor_id(one), Site::Media.visitor_id(one));
}

#[test]
fn only_a_listed_site_can_read_an_answer() {
    for site in Site::iter() {
        let answer = readable_by_site(
            &from_origin(site.origin()),
            StatusCode::BAD_REQUEST.into_response(),
        );
        let headers = answer.headers();
        assert_eq!(headers[header::ACCESS_CONTROL_ALLOW_ORIGIN], site.origin());
        assert_eq!(headers[header::CACHE_CONTROL], "no-store");
        // None of them may call the rest of the API with the person's cookies.
        assert!(!rox_cors::is_app_origin(site.origin()), "{site:?}");
    }
    for origin in [
        "https://evil.example",
        "https://rox.media.evil.example",
        "null",
    ] {
        let answer = readable_by_site(&from_origin(origin), StatusCode::OK.into_response());
        assert!(
            !answer
                .headers()
                .contains_key(header::ACCESS_CONTROL_ALLOW_ORIGIN),
            "{origin}"
        );
    }
}

#[tokio::test]
async fn the_services_own_cors_leaves_a_sites_permission_alone() {
    use tower::ServiceExt;
    let answer_to = async |origin: &'static str| {
        let app: axum::Router = axum::Router::new()
            .route("/ready", axum::routing::get(ready))
            .layer(tower_cookies::CookieManagerLayer::new())
            .layer(rox_cors::cors_layer_with_headers(vec![]));
        let request = axum::http::Request::get("/ready")
            .header(header::ORIGIN, origin)
            .body(axum::body::Body::empty())
            .unwrap();
        app.oneshot(request).await.unwrap()
    };

    let answer = answer_to("https://rox.media").await;
    let allowed: Vec<_> = answer
        .headers()
        .get_all(header::ACCESS_CONTROL_ALLOW_ORIGIN)
        .iter()
        .collect();
    assert_eq!(allowed, ["https://rox.media"]);
    // The browser sends the cookies along only with this.
    assert_eq!(
        answer.headers()[header::ACCESS_CONTROL_ALLOW_CREDENTIALS],
        "true"
    );

    let refused = answer_to("https://evil.example").await;
    assert!(
        !refused
            .headers()
            .contains_key(header::ACCESS_CONTROL_ALLOW_ORIGIN)
    );
}

#[tokio::test]
async fn ready_says_whether_a_session_came_along() {
    for (cookie, expected) in [("other", false), ("__Host-rox-refresh-token", true)] {
        let cookies = Cookies::default();
        cookies.add(tower_cookies::Cookie::new(cookie, "fake"));
        let body = ready(cookies, from_origin("https://status.rox.one"))
            .await
            .into_body();
        let bytes = body.collect().await.unwrap().to_bytes();
        let answer: SiteSignInReady = serde_json::from_slice(&bytes).unwrap();
        assert_eq!(answer.signed_in, expected, "{cookie}");
    }
}

#[test]
fn the_page_goes_back_only_to_the_sites_own_address() {
    let page = start_page(Site::Directory, "https://app.example");
    assert!(page.contains(r#"data-callback="https://rox.directory/rox-sso""#));
    assert!(page.contains(r#"data-login="https://app.example/app/login""#));
    assert!(!page.contains("{client}"));

    let page = start_page(Site::Computer, "https://app.example");
    assert!(page.contains(r#"data-callback="https://rox.computer/console/rox-sso""#));
}

#[tokio::test]
async fn no_page_may_frame_the_start_page() {
    let page = start(Query(SiteSignInStart {
        client: Site::Media,
    }))
    .await;
    let policy = page.headers()[header::CONTENT_SECURITY_POLICY]
        .to_str()
        .unwrap();
    assert!(policy.contains("frame-ancestors 'none'"));
    assert!(!policy.contains("script-src 'unsafe-inline'"));
    assert_eq!(page.headers()[header::X_FRAME_OPTIONS], "DENY");
}

#[tokio::test(flavor = "current_thread")]
async fn telemetry_carries_no_code_secret_name_or_email() {
    async fn every_outcome(cache: &RoxCache, codes: &[String; 4]) {
        let ask = |code: &str, verifier: &str| request(Site::Media, code, verifier);
        let _ = redeem(cache, &ask(&codes[0], VERIFIER), describes).await;
        let _ = redeem(cache, &ask(&codes[0], VERIFIER), describes).await;
        let _ = redeem(cache, &ask(&codes[1], "wrong-secret"), describes).await;
        let _ = redeem(cache, &ask(&codes[2], VERIFIER), account_closed).await;
        let other_site = request(Site::Stats, &codes[3], VERIFIER);
        let _ = redeem(cache, &other_site, describes).await;
    }
    async fn codes(cache: &RoxCache) -> [String; 4] {
        [
            issued(cache, Site::Media).await,
            issued(cache, Site::Media).await,
            issued(cache, Site::Media).await,
            issued(cache, Site::Media).await,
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
        "wrong_site",
        "account_unavailable",
    ] {
        assert!(
            text.contains(&format!("outcome=\"{outcome}\"")),
            "missing {outcome}: {text}"
        );
    }
    for secret in
        codes
            .iter()
            .map(String::as_str)
            .chain([VERIFIER, "wrong-secret", CHALLENGE, EMAIL, NAME])
    {
        assert!(!text.contains(secret), "{secret} reached telemetry: {text}");
    }
}
