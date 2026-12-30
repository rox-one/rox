use super::*;
use crate::rpc::fusionauth_fixture;
use serde_json::json;
use uuid::Uuid;
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{method, path},
};

const EMAIL: &str = "owner@example.com";

async fn account(db: &PgPool, status: &str) {
    let id = Uuid::now_v7();
    sqlx::query("INSERT INTO accounts (id, status, activated_at) VALUES ($1, $2, NOW())")
        .bind(id)
        .bind(status)
        .execute(db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO account_user_links (account_id, user_profile_id, is_primary)
         VALUES ($1, $2, TRUE)",
    )
    .bind(id)
    .bind(format!("macro|{EMAIL}"))
    .execute(db)
    .await
    .unwrap();
}

/// A FusionAuth that signs anyone in. It has no `/api/passwordless/send`, so
/// a sign-in that mailed a code would fail.
async fn sign_in_provider() -> MockServer {
    let server = MockServer::start().await;
    Mock::given(method("POST"))
        .and(path("/api/passwordless/start"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({ "code": "fake-code" })))
        .mount(&server)
        .await;
    Mock::given(method("POST"))
        .and(path("/api/passwordless/login"))
        .respond_with(ResponseTemplate::new(200).set_body_json(json!({
            "token": "fake-access-token",
            "refreshToken": "fake-refresh-token",
            "user": { "id": "fake-user", "email": EMAIL },
            "state": { "redirect_uri": "https://macro.example/app" },
        })))
        .mount(&server)
        .await;
    server
}

#[sqlx::test(migrator = "rox_db_migrator::ROX_DB_MIGRATIONS")]
async fn an_active_account_gets_a_session(db: PgPool) {
    account(&db, "active").await;
    let provider = sign_in_provider().await;

    let tokens = start_session(&db, &fusionauth_fixture::client(&provider), EMAIL, None)
        .await
        .unwrap();
    assert_eq!(tokens.access_token, "fake-access-token");
    assert_eq!(tokens.refresh_token, "fake-refresh-token");
}

#[sqlx::test(migrator = "rox_db_migrator::ROX_DB_MIGRATIONS")]
async fn a_suspended_or_closed_account_never_reaches_the_provider(db: PgPool) {
    account(&db, "active").await;
    let provider = sign_in_provider().await;

    for status in ["suspended", "closed"] {
        sqlx::query("UPDATE accounts SET status = $1")
            .bind(status)
            .execute(&db)
            .await
            .unwrap();
        let refused = start_session(&db, &fusionauth_fixture::client(&provider), EMAIL, None)
            .await
            .err()
            .unwrap();
        assert_eq!(refused.into_response().status(), StatusCode::FORBIDDEN);
    }
    assert!(provider.received_requests().await.unwrap().is_empty());
}

#[sqlx::test(migrator = "rox_db_migrator::ROX_DB_MIGRATIONS")]
async fn a_provider_outage_is_a_bad_gateway(db: PgPool) {
    account(&db, "active").await;
    let provider = MockServer::start().await;
    Mock::given(method("POST"))
        .respond_with(ResponseTemplate::new(503))
        .mount(&provider)
        .await;

    let failed = start_session(&db, &fusionauth_fixture::client(&provider), EMAIL, None)
        .await
        .err()
        .unwrap();
    assert_eq!(failed.into_response().status(), StatusCode::BAD_GATEWAY);
}

#[sqlx::test(migrator = "rox_db_migrator::ROX_DB_MIGRATIONS")]
async fn a_blocked_address_never_reaches_the_provider(db: PgPool) {
    account(&db, "active").await;
    let provider = sign_in_provider().await;
    sqlx::query(r#"INSERT INTO "BlockedEmail" (email) VALUES ($1)"#)
        .bind(EMAIL)
        .execute(&db)
        .await
        .unwrap();

    for email in [EMAIL, "Owner@Example.com", "owner+other@example.com"] {
        let refused = start_session(&db, &fusionauth_fixture::client(&provider), email, None)
            .await
            .err()
            .unwrap();
        assert_eq!(refused.refusal_reason(), "email_blocked", "{email}");
        assert_eq!(refused.into_response().status(), StatusCode::FORBIDDEN);
    }
    assert!(provider.received_requests().await.unwrap().is_empty());
}

/// Some older ids keep their capitals; their accounts can be suspended too.
#[sqlx::test(migrator = "rox_db_migrator::ROX_DB_MIGRATIONS")]
async fn an_id_with_capitals_is_still_found(db: PgPool) {
    account(&db, "suspended").await;
    sqlx::query("UPDATE account_user_links SET user_profile_id = 'macro|Owner@example.com'")
        .execute(&db)
        .await
        .unwrap();
    let provider = sign_in_provider().await;

    let refused = start_session(&db, &fusionauth_fixture::client(&provider), EMAIL, None).await;
    assert!(matches!(refused, Err(NewSessionError::AccountInactive)));
}
