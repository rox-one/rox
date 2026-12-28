use mcp_auth_proxy::domain::redirect_uri::{RedirectTrust, RedirectUriPolicy};

use super::*;

#[test]
fn default_redirect_hosts_trust_vetted_https_and_loopback_and_consent_native_schemes() {
    let policy = RedirectUriPolicy::new(DEFAULT_MCP_ALLOWED_REDIRECT_HOSTS);

    for trusted in [
        "https://claude.ai/api/mcp/auth_callback",
        "https://claude.com/api/mcp/auth_callback",
        "https://chatgpt.com/connector_platform_oauth_redirect",
        "https://chat.openai.com/aip/oauth/callback",
        "https://cursor.com/agents/mcp/oauth/callback",
        "https://www.cursor.com/agents/mcp/oauth/callback",
        "http://127.0.0.1:43123/oauth/callback",
        "http://localhost:8123/oauth/callback",
    ] {
        assert_eq!(
            policy.trust(trusted),
            Some(RedirectTrust::Trusted),
            "{trusted}"
        );
    }

    for native in [
        "cursor://anysphere.cursor-mcp/oauth/callback",
        "vscode://vscode.mcp/oauth/callback",
        "windsurf://codeium.windsurf/oauth/callback",
        "claude://claude.ai/oauth/callback",
    ] {
        assert_eq!(
            policy.trust(native),
            Some(RedirectTrust::RequiresConsent),
            "{native}"
        );
    }
}

#[tokio::test]
async fn configured_hosts_can_initialize_and_other_hosts_are_rejected() {
    use axum::{
        Router,
        body::Body,
        http::{Request, StatusCode},
    };
    use tower::ServiceExt as _;
    #[derive(Clone)]
    struct Empty;
    impl rmcp::ServerHandler for Empty {}
    let service = StreamableHttpService::new(
        || Ok(Empty),
        Arc::new(LocalSessionManager::default()),
        server_config("mcp.example.test".into(), "agent-harness-service".into()),
    );
    let app = Router::new().nest_service("/mcp", service);
    for (host, expected) in [
        ("mcp.example.test", StatusCode::OK),
        ("agent-harness-service:8080", StatusCode::OK),
        ("app.rox.one", StatusCode::OK),
        ("rox.one", StatusCode::OK),
        ("mcp.rox.one", StatusCode::OK),
        ("gateway.rox.one", StatusCode::OK),
        ("dev-gateway.rox.one", StatusCode::OK),
        ("localhost:8101", StatusCode::OK),
        ("127.0.0.1:8101", StatusCode::OK),
        ("unconfigured.test", StatusCode::FORBIDDEN),
    ] {
        let response = app.clone().oneshot(Request::post("/mcp")
            .header("host", host)
            .header("content-type", "application/json")
            .header("accept", "application/json, text/event-stream")
            .body(Body::from(r#"{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"test","version":"1"}}}"#)).unwrap()).await.unwrap();
        assert_eq!(response.status(), expected, "host={host}");
    }
}
