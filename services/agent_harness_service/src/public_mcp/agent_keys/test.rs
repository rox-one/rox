use std::{
    collections::HashMap,
    sync::{Arc, Mutex},
};

use ai_toolset::ToolCaller;
use axum::{
    Router,
    body::Body,
    http::{Request, StatusCode, header::AUTHORIZATION},
    middleware as axum_mw,
    routing::post,
};
use mcp_auth_proxy::{
    domain::{
        access_token_clients::AccessTokenClients,
        models::{RefreshTokenBinding, RegisteredClient},
        ports::{
            ClientRegistrationStore, GrantRevokedFuture, RefreshTokenBindingFuture,
            RefreshTokenBindingStore, RegisteredClientFuture, StoreWriteFuture,
        },
        user_api_keys::McpUserApiKeys,
    },
    inbound::middleware::{BearerAuth, McpAuthMethod, validate_bearer},
};
use model_user::UserContext;
use rootcause::Report;
use rox_auth::{
    middleware::decode_jwt::JwtValidationArgs,
    rox_api_token::{EncodeMacroApiTokenArgs, encode_macro_api_token},
};
use rox_authorization_core::{
    models::{
        AccountManagerCredential, AccountManagerVia, AuthorizedUserApiKey, RoxAuthorizationError,
        ScopeSet,
    },
    ports::UserApiKeyAuthorizer,
};
use rox_user_id::user_id::RoxUserIdStr;
use tower::ServiceExt as _;

const HUMAN_USER: &str = "macro|human@example.com";
const REGISTERED_AGENT: &str = "macro|custom-agent@agents.macro.invalid";
const TEAMMATE_AGENT: &str = "macro|sam-rivera-abc123@agents.macro.invalid";

const HUMAN_KEY: &str = "rox_app_human_key";
const REGISTERED_AGENT_KEY: &str = "rox_app_registered_agent_key";
const TEAMMATE_KEY: &str = "rox_app_teammate_key";
const DELEGATED_KEY: &str = "mak_delegated_grant_key";
const REVOKED_KEY: &str = "rox_app_revoked_key";

const PRIVATE: &str = include_str!(
    "../../../../../tooling/xtask/crates/xtask_local/src/local/identity/macro-api-token.local.private.pem"
);
const PUBLIC: &str = include_str!(
    "../../../../../tooling/xtask/crates/xtask_local/src/local/identity/macro-api-token.local.public.pem"
);

#[derive(Clone, Default)]
struct FakeAuthorizer {
    keys: Arc<HashMap<String, AuthorizedUserApiKey>>,
}

impl FakeAuthorizer {
    fn with_fixtures() -> Self {
        let mut keys = HashMap::new();
        for (key, user_id, account_manager) in [
            (HUMAN_KEY, HUMAN_USER, None),
            (REGISTERED_AGENT_KEY, REGISTERED_AGENT, None),
            (TEAMMATE_KEY, TEAMMATE_AGENT, None),
            (
                DELEGATED_KEY,
                HUMAN_USER,
                Some(AccountManagerCredential {
                    grant_id: uuid::Uuid::from_u128(0xdead),
                    manager_user_id: RoxUserIdStr::try_from(TEAMMATE_AGENT.to_owned()).unwrap(),
                    scopes: ScopeSet::ALL,
                    via: AccountManagerVia::LegacyKey,
                }),
            ),
        ] {
            keys.insert(
                key.to_owned(),
                AuthorizedUserApiKey {
                    user_context: UserContext {
                        user_id: user_id.to_owned(),
                        fusion_user_id: "fixture-fa-id".to_owned(),
                        permissions: None,
                        organization_id: None,
                    },
                    account_manager,
                },
            );
        }
        Self {
            keys: Arc::new(keys),
        }
    }
}

impl UserApiKeyAuthorizer for FakeAuthorizer {
    async fn authorize_user_api_key(
        &self,
        api_key: &str,
    ) -> Result<AuthorizedUserApiKey, Report<RoxAuthorizationError>> {
        self.keys
            .get(api_key)
            .cloned()
            .ok_or_else(|| Report::new(RoxAuthorizationError::InvalidCredentials))
    }
}

#[derive(Default)]
struct FakeClients {
    clients: Mutex<HashMap<String, RegisteredClient>>,
    bindings: Mutex<HashMap<String, RefreshTokenBinding>>,
}

impl ClientRegistrationStore for FakeClients {
    fn insert_client<'a>(&'a self, client: &'a RegisteredClient) -> StoreWriteFuture<'a> {
        Box::pin(async move {
            self.clients
                .lock()
                .unwrap()
                .insert(client.client_id.clone(), client.clone());
            Ok(())
        })
    }

    fn find_client<'a>(&'a self, client_id: &'a str) -> RegisteredClientFuture<'a> {
        Box::pin(async move { Ok(self.clients.lock().unwrap().get(client_id).cloned()) })
    }
}

impl RefreshTokenBindingStore for FakeClients {
    fn bind<'a>(
        &'a self,
        digest: &'a str,
        binding: &'a RefreshTokenBinding,
    ) -> StoreWriteFuture<'a> {
        Box::pin(async move {
            self.bindings
                .lock()
                .unwrap()
                .insert(digest.to_owned(), binding.clone());
            Ok(())
        })
    }

    fn binding<'a>(&'a self, digest: &'a str) -> RefreshTokenBindingFuture<'a> {
        Box::pin(async move { Ok(self.bindings.lock().unwrap().get(digest).cloned()) })
    }

    fn unbind<'a>(&'a self, digest: &'a str) -> StoreWriteFuture<'a> {
        Box::pin(async move {
            self.bindings.lock().unwrap().remove(digest);
            Ok(())
        })
    }

    fn revoke_grant<'a>(&'a self, _grant_id: &'a str) -> StoreWriteFuture<'a> {
        Box::pin(async { Ok(()) })
    }

    fn is_grant_revoked<'a>(&'a self, _grant_id: &'a str) -> GrantRevokedFuture<'a> {
        Box::pin(async { Ok(false) })
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
struct SeenAuth {
    user: String,
    method: McpAuthMethod,
    caller: ToolCaller,
}

fn app(
    authorizer: FakeAuthorizer,
    registry: Arc<FakeClients>,
    seen: Arc<Mutex<Option<SeenAuth>>>,
) -> Router {
    let clients = AccessTokenClients::new(
        Arc::clone(&registry) as Arc<dyn RefreshTokenBindingStore>,
        registry as Arc<dyn ClientRegistrationStore>,
    );
    let auth = BearerAuth {
        jwt_args: JwtValidationArgs::testing_macro_token("fixture", PUBLIC),
        clients,
        user_api_keys: Some(Arc::new(authorizer) as Arc<dyn McpUserApiKeys>),
        connection_evidence: None,
        require_mcp_scope: false,
    };
    Router::new()
        .route(
            "/mcp",
            post(move |request: Request<Body>| async move {
                let ext = request.extensions();
                *seen.lock().unwrap() = Some(SeenAuth {
                    user: ext.get::<RoxUserIdStr<'static>>().unwrap().to_string(),
                    method: *ext.get::<McpAuthMethod>().unwrap(),
                    caller: ext.get::<ToolCaller>().unwrap().clone(),
                });
                StatusCode::OK
            }),
        )
        .layer(axum_mw::from_fn_with_state(auth, validate_bearer))
}

fn api_token(user: &str, scope: Option<&str>) -> String {
    encode_macro_api_token(EncodeMacroApiTokenArgs {
        fusionauth_id: "fixture-fa-id".into(),
        rox_user_id: user.into(),
        organization_id: None,
        issuer: "fixture".into(),
        private_key: PRIVATE.into(),
        expiry_seconds: 60,
        agent_id: None,
        agent_via: None,
        agent_correlation_id: None,
        agent_session_id: None,
        routine_id: None,
        routine_run: None,
        agent_scope: scope.map(str::to_owned),
        artifact_id: None,
    })
    .unwrap()
}

#[tokio::test]
async fn active_human_and_agent_api_keys_authenticate_without_teammate_rollout_gate() {
    let authorizer = FakeAuthorizer::with_fixtures();
    let registry = Arc::new(FakeClients::default());
    let seen = Arc::new(Mutex::new(None));
    let router = app(authorizer, registry, Arc::clone(&seen));

    for (header, key, expected_user) in [
        ("x-rox-user-api-key", HUMAN_KEY, HUMAN_USER),
        ("x-rox-user-api-key", REGISTERED_AGENT_KEY, REGISTERED_AGENT),
        ("x-macro-user-api-key", TEAMMATE_KEY, TEAMMATE_AGENT),
    ] {
        *seen.lock().unwrap() = None;
        let response = router
            .clone()
            .oneshot(
                Request::post("/mcp")
                    .header(header, key)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(
            response.status(),
            StatusCode::OK,
            "header={header} key={key}"
        );
        assert_eq!(
            seen.lock().unwrap().take(),
            Some(SeenAuth {
                user: expected_user.to_owned(),
                method: McpAuthMethod::ApiKey,
                caller: ToolCaller::ApiKey,
            })
        );
    }
}

#[tokio::test]
async fn invalid_revoked_and_delegated_api_keys_are_rejected() {
    let authorizer = FakeAuthorizer::with_fixtures();
    let registry = Arc::new(FakeClients::default());
    let seen = Arc::new(Mutex::new(None));
    let router = app(authorizer, registry, Arc::clone(&seen));

    for key in [REVOKED_KEY, "unknown-key", DELEGATED_KEY] {
        *seen.lock().unwrap() = None;
        let response = router
            .clone()
            .oneshot(
                Request::post("/mcp")
                    .header("x-rox-user-api-key", key)
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .unwrap();
        assert_eq!(response.status(), StatusCode::UNAUTHORIZED, "key={key}");
        assert!(
            seen.lock().unwrap().is_none(),
            "key={key} must not reach handler"
        );
    }
}

#[tokio::test]
async fn oauth_mcp_bearer_and_api_tokens_continue_working() {
    let authorizer = FakeAuthorizer::with_fixtures();
    let registry = Arc::new(FakeClients::default());
    let clients = AccessTokenClients::new(
        Arc::clone(&registry) as Arc<dyn RefreshTokenBindingStore>,
        Arc::clone(&registry) as Arc<dyn ClientRegistrationStore>,
    );
    registry
        .insert_client(&RegisteredClient {
            client_id: "client-1".to_owned(),
            client_name: "Claude".to_owned(),
            redirect_uris: vec!["https://claude.ai/api/mcp/auth_callback".to_owned()],
        })
        .await
        .unwrap();
    let oauth_token = api_token(HUMAN_USER, Some("mcp"));
    clients
        .bind(
            &oauth_token,
            &RefreshTokenBinding {
                client_id: "client-1".to_owned(),
                grant_id: "grant-1".to_owned(),
            },
        )
        .await
        .unwrap();
    let unscoped_token = api_token(REGISTERED_AGENT, None);

    let seen = Arc::new(Mutex::new(None));
    let router = app(authorizer, registry, Arc::clone(&seen));

    let oauth_response = router
        .clone()
        .oneshot(
            Request::post("/mcp")
                .header(AUTHORIZATION, format!("Bearer {oauth_token}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(oauth_response.status(), StatusCode::OK);
    assert_eq!(
        seen.lock().unwrap().take(),
        Some(SeenAuth {
            user: HUMAN_USER.to_owned(),
            method: McpAuthMethod::OAuth,
            caller: ToolCaller::McpClient {
                name: Some("Claude".to_owned()),
            },
        })
    );

    let api_response = router
        .oneshot(
            Request::post("/mcp")
                .header(AUTHORIZATION, format!("Bearer {unscoped_token}"))
                .body(Body::empty())
                .unwrap(),
        )
        .await
        .unwrap();
    assert_eq!(api_response.status(), StatusCode::OK);
    assert_eq!(
        seen.lock().unwrap().take(),
        Some(SeenAuth {
            user: REGISTERED_AGENT.to_owned(),
            method: McpAuthMethod::ApiKey,
            caller: ToolCaller::ApiKey,
        })
    );
}
