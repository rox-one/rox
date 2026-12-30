use wiremock::matchers::{body_json, header, method, path, query_param_is_missing};
use wiremock::{Mock, MockServer, ResponseTemplate};

use crate::{FusionAuthClient, jwt::ApplicationSession};

fn client(base_url: String) -> FusionAuthClient {
    FusionAuthClient::new(
        "api-key".into(),
        "application-id".into(),
        "client-secret".into(),
        base_url,
        "http://localhost:28011/oauth/redirect".into(),
        "google-client-id".into(),
        "google-client-secret".into(),
    )
}

#[tokio::test]
async fn revoke_refresh_token_sends_the_token_as_json() {
    let server = MockServer::start().await;
    Mock::given(method("DELETE"))
        .and(path("/api/jwt/refresh"))
        .and(header("authorization", "api-key"))
        .and(header("content-type", "application/json"))
        .and(body_json(serde_json::json!({ "token": "refresh-token" })))
        .and(query_param_is_missing("token"))
        .respond_with(ResponseTemplate::new(200))
        .expect(1)
        .mount(&server)
        .await;

    client(server.uri())
        .revoke_refresh_token("refresh-token")
        .await
        .expect("revocation should succeed");
}

#[tokio::test]
async fn revoke_refresh_token_treats_an_unknown_token_as_revoked() {
    let server = MockServer::start().await;
    Mock::given(method("DELETE"))
        .and(path("/api/jwt/refresh"))
        .respond_with(ResponseTemplate::new(404))
        .expect(1)
        .mount(&server)
        .await;

    client(server.uri())
        .revoke_refresh_token("already-revoked")
        .await
        .expect("an unknown token is already revoked");
}

#[tokio::test]
async fn revoke_refresh_token_reports_a_server_error() {
    let server = MockServer::start().await;
    Mock::given(method("DELETE"))
        .and(path("/api/jwt/refresh"))
        .respond_with(ResponseTemplate::new(503).set_body_string("unavailable"))
        .expect(1)
        .mount(&server)
        .await;

    let error = client(server.uri())
        .revoke_refresh_token("refresh-token")
        .await
        .expect_err("a server error must not count as a revocation");
    assert_eq!(
        error.upstream().map(|upstream| upstream.failure),
        Some(upstream_error::UpstreamFailure::Unavailable)
    );
}

#[tokio::test]
async fn end_sso_sessions_revokes_only_tokens_without_an_application() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/jwt/refresh"))
        .and(wiremock::matchers::query_param("userId", "user-id"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "refreshTokens": [
                { "id": "00000000-0000-0000-0000-000000000001", "applicationId": null },
                { "id": "00000000-0000-0000-0000-000000000002" },
                {
                    "id": "00000000-0000-0000-0000-000000000003",
                    "applicationId": "00000000-0000-0000-0000-0000000000a9",
                },
            ]
        })))
        .expect(1)
        .mount(&server)
        .await;
    // An SSO session that is already gone counts as ended.
    Mock::given(method("DELETE"))
        .and(path(
            "/api/jwt/refresh/00000000-0000-0000-0000-000000000001",
        ))
        .respond_with(ResponseTemplate::new(404))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("DELETE"))
        .and(path(
            "/api/jwt/refresh/00000000-0000-0000-0000-000000000002",
        ))
        .respond_with(ResponseTemplate::new(200))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("DELETE"))
        .and(path(
            "/api/jwt/refresh/00000000-0000-0000-0000-000000000003",
        ))
        .respond_with(ResponseTemplate::new(200))
        .expect(0)
        .mount(&server)
        .await;

    let ended = client(server.uri())
        .end_sso_sessions("user-id")
        .await
        .expect("sessions should end");
    assert_eq!(ended, 2);
}

#[tokio::test]
async fn end_sso_sessions_reports_a_failed_lookup() {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/jwt/refresh"))
        .respond_with(ResponseTemplate::new(503))
        .expect(1)
        .mount(&server)
        .await;

    let error = client(server.uri())
        .end_sso_sessions("user-id")
        .await
        .expect_err("a failed lookup ends nothing");
    assert_eq!(
        error.upstream().map(|upstream| upstream.failure),
        Some(upstream_error::UpstreamFailure::Unavailable)
    );
}

#[tokio::test]
async fn application_sessions_are_the_devices_signed_in_to_this_application() {
    let application = "00000000-0000-0000-0000-0000000000a9";
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/jwt/refresh"))
        .and(wiremock::matchers::query_param("userId", "user-id"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({
            "refreshTokens": [
                {
                    "id": "00000000-0000-0000-0000-000000000001",
                    "applicationId": application,
                    "insertInstant": 1000,
                    "metaData": {
                        "device": { "name": "macOS Chrome", "lastAccessedInstant": 2000 },
                        "scopes": ["offline_access"],
                    },
                    "token": "secret",
                },
                {
                    "id": "00000000-0000-0000-0000-000000000002",
                    "applicationId": application,
                    "insertInstant": 1000,
                },
                { "id": "00000000-0000-0000-0000-000000000003" },
                {
                    "id": "00000000-0000-0000-0000-000000000004",
                    "applicationId": "00000000-0000-0000-0000-0000000000b0",
                },
            ]
        })))
        .mount(&server)
        .await;

    let sessions = FusionAuthClient::new(
        "api-key".into(),
        application.to_uppercase(),
        "client-secret".into(),
        server.uri(),
        "http://localhost:28011/oauth/redirect".into(),
        "google-client-id".into(),
        "google-client-secret".into(),
    )
    .application_sessions("user-id")
    .await
    .expect("sessions should be listed");

    assert_eq!(
        sessions,
        [
            ApplicationSession {
                id: uuid::Uuid::from_u128(1),
                device_name: Some("macOS Chrome".into()),
                last_active_ms: Some(2000),
            },
            ApplicationSession {
                id: uuid::Uuid::from_u128(2),
                device_name: None,
                last_active_ms: Some(1000),
            },
        ]
    );
}
