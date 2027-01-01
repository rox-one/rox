use crate::api::context::ApiContext;
use anyhow::Context;
use axum::Router;
use axum::extract::Request;
use axum::http::{HeaderName, HeaderValue, StatusCode, header::CACHE_CONTROL};
use axum::middleware::Next;
use axum::response::IntoResponse;
use feature_flags_core::rox_account::RoxAccountFlags;
use native_app_service_inbound::RouterState;
use rox_auth::constant::ROX_REFRESH_TOKEN_HEADER;
use rox_tower_layers::RoxRequestIdAndTracingLayer;
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;
use team_usage_inbound::recent_router::RecentConsumptionRouterState;
use teams_outbound::pg_invite_link_v2::load_invite_link_v2_keyring;
use tower_http::compression::CompressionLayer;
use utoipa::OpenApi;
use utoipa_swagger_ui::SwaggerUi;

// Utilities
pub(crate) mod context;

// Routes
mod account_cabinet;
mod agent_api_keys;
mod codex;
mod cursor_api_key;
#[allow(unused_imports)]
mod email;
mod link;
#[allow(unused_imports)]
mod merge;
mod mobile_welcome_email;
mod new_session;

mod github_issues;
mod github_pull_requests;
mod gitlab;
mod global_defaults;
mod health;
mod inference_keys;
mod inference_usage;
mod internal;
mod jwt;
mod jwt_session;
mod login;
mod login_code_email;
mod logout;
mod oauth;
mod oauth2;
mod owner;
mod permissions;
mod permissions_extractor;
mod registration;
mod session;
pub(crate) mod signup_policy;
mod team_bot_limits;
mod user;

pub use user::stripe::StripePrices;
pub(crate) mod webhooks;

// Misc
mod middleware;
pub(crate) mod swagger;
mod utils;

#[cfg(test)]
mod test;
#[cfg(test)]
pub(crate) mod trace_capture;

/// Path prefix the shared gateway ALB forwards unmodified. Dual-mounted
/// alongside `/` so the dedicated ALB keeps working during cutover.
const GATEWAY_PATH_PREFIX: &str = "/auth";

pub(crate) async fn setup_and_serve(
    state: ApiContext,
    port: usize,
    shutdown: impl Future<Output = ()> + Send + 'static,
) -> anyhow::Result<()> {
    let cors = rox_cors::cors_layer_with_headers(vec![
        HeaderName::from_static(ROX_REFRESH_TOKEN_HEADER),
        HeaderName::from_static(owner::CSRF),
        // Click ids on the passwordless POST. A header that is not listed here
        // fails the cross-origin preflight and the sign-in never starts.
        HeaderName::from_static("x-macro-fbp"),
        HeaderName::from_static("x-macro-fbc"),
    ]);

    let env = state.environment;
    let app = api_router(state)
        .layer(RoxRequestIdAndTracingLayer::new(Duration::from_millis(200)).into_inner())
        // The health router is attached here so we don't attach the logging middleware to it
        .merge(health::router())
        .layer(cors)
        .layer(CompressionLayer::new());
    // Swagger sits outside the dual-mount. Nested under `/auth`, the absolute
    // `/api-doc/openapi.json` URL in the UI would 404 on the gateway.
    let app = mount_at_root_and_prefix(app).merge(swagger_ui());

    let listener = tokio::net::TcpListener::bind(format!("0.0.0.0:{}", port))
        .await
        .unwrap();
    tracing::info!(
        "authentication service is up and running with environment {:?} on port {}",
        &env,
        &port
    );
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .with_graceful_shutdown(shutdown)
    .await
    .context("error starting service")
}

fn mount_at_root_and_prefix(inner: Router) -> Router {
    Router::new()
        .merge(inner.clone())
        .nest(GATEWAY_PATH_PREFIX, inner)
}

fn swagger_ui() -> Router {
    Router::new()
        .merge(SwaggerUi::new("/docs").url("/api-doc/openapi.json", swagger::ApiDoc::openapi()))
        .merge(
            SwaggerUi::new("/auth/docs")
                .url("/auth/api-doc/openapi.json", swagger::ApiDoc::openapi()),
        )
}

fn computer_router_state(
    state: &ApiContext,
) -> hosted_runtimes_inbound::axum_router::ComputerRouterState<
    hosted_runtimes_outbound::pg::PgComputerRepo,
    crate::outbound::paid_plan::TeamPaidPlan<crate::api::context::TeamsServiceType>,
    hosted_runtimes_core::service::SystemClock,
    crate::api::context::EntityAccessServiceType,
    crate::api::context::AuthorizationService,
    hosted_runtimes_outbound::pg::PgComputerRepo,
> {
    hosted_runtimes_inbound::axum_router::ComputerRouterState {
        service: state.computer_service.clone(),
        entity_access_service: state.entity_access_service.clone(),
        authorization_state: state.authorization_state.clone(),
    }
}

fn unavailable_public_invites_router() -> Router {
    Router::new().route(
        "/public/invites/exchange",
        axum::routing::post(|| async {
            (
                StatusCode::SERVICE_UNAVAILABLE,
                axum::Json(serde_json::json!({
                    "code": "invite_keyring_unconfigured",
                    "message": "team invite link service is not configured",
                })),
            )
        }),
    )
}

fn gate_public_profiles_router(inner: Router, flags_override: Option<RoxAccountFlags>) -> Router {
    inner.layer(axum::middleware::from_fn(
        move |request: Request, next: Next| async move {
            let flags = flags_override.unwrap_or_else(|| {
                RoxAccountFlags::from_env_lookup(|key| {
                    rox_env_var::optional_read_env_var(key).ok().flatten()
                })
            });
            if !flags.security_posture().public_profile_serving_allowed() {
                let mut response = StatusCode::NOT_FOUND.into_response();
                response
                    .headers_mut()
                    .insert(CACHE_CONTROL, HeaderValue::from_static("no-store"));
                return response;
            }
            next.run(request).await
        },
    ))
}

const FORBIDDEN_DELEGATION_HEADERS: &[&str] = &[
    "x-rox-target-account-id",
    "x-rox-acting-as-account-id",
    "x-rox-team-delegation",
    "x-rox-team-owner-view",
];

struct CabinetPublicProfileAuthResolver {
    authorization_state:
        rox_authorization_inbound::RoxAuthorizationState<crate::api::context::AuthorizationService>,
    account_resolver: Arc<dyn crate::api::inference_keys::AccountIdResolver>,
}

impl channels_inbound::public_profiles::PublicProfileAuthResolver
    for CabinetPublicProfileAuthResolver
{
    fn resolve_actor<'a>(
        &'a self,
        headers: &'a axum::http::HeaderMap,
    ) -> channels_core::public_profiles::StoreFuture<'a, channels_core::public_profiles::ProfileActor>
    {
        use axum::extract::FromRequestParts as _;
        use channels_core::public_profiles::{ProfileActor, PublicProfileError};
        use rox_authorization_core::models::CredentialOrigin;
        use rox_authorization_inbound::{RoxAuthorizationExtractor, UserOnly, is_program_run};

        Box::pin(async move {
            let mut request = axum::http::Request::builder()
                .method("GET")
                .uri("/account/pages")
                .body(())
                .map_err(|_| PublicProfileError::Unauthorized)?;
            *request.headers_mut() = headers.clone();
            let (mut parts, _) = request.into_parts();
            let extractor = RoxAuthorizationExtractor::<
                crate::api::context::AuthorizationService,
                UserOnly,
            >::from_request_parts(&mut parts, &self.authorization_state)
            .await
            .map_err(|_| PublicProfileError::Unauthorized)?;
            let user = &extractor.authorization;
            if matches!(
                user.origin,
                CredentialOrigin::AccountManager(_)
                    | CredentialOrigin::ScopedMacroApiJwt
                    | CredentialOrigin::Bot
                    | CredentialOrigin::Harness
                    | CredentialOrigin::Internal
            ) || is_program_run(user.attribution(), headers)
                || FORBIDDEN_DELEGATION_HEADERS
                    .iter()
                    .any(|header| headers.contains_key(*header))
            {
                return Err(PublicProfileError::Forbidden);
            }
            let account_id = self
                .account_resolver
                .resolve_account_id(user)
                .await
                .map_err(|err| PublicProfileError::Storage(format!("{err:?}")))?
                .ok_or(PublicProfileError::Unauthorized)?;
            Ok(ProfileActor::account(account_id))
        })
    }
}

struct DohDnsTxtVerifier {
    client: Option<reqwest::Client>,
}

impl DohDnsTxtVerifier {
    fn new() -> Self {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(5))
            .build()
            .ok();
        Self { client }
    }
}

impl channels_core::public_profiles::DnsTxtVerifier for DohDnsTxtVerifier {
    fn verify_txt_record<'a>(
        &'a self,
        hostname: &'a str,
        expected_value: &'a str,
    ) -> channels_core::public_profiles::StoreFuture<'a, bool> {
        use channels_core::public_profiles::PublicProfileError;

        Box::pin(async move {
            let no_answer =
                |reason: &str| PublicProfileError::Storage(format!("DNS lookup: {reason}"));
            let Some(client) = &self.client else {
                return Err(no_answer("no client"));
            };
            let lookup_name = format!("_rox-verify.{hostname}");
            let response = match client
                .get("https://cloudflare-dns.com/dns-query")
                .header("accept", "application/dns-json")
                .query(&[("name", lookup_name.as_str()), ("type", "TXT")])
                .send()
                .await
            {
                Ok(resp) if resp.status().is_success() => resp,
                _ => return Err(no_answer("request failed")),
            };
            let text = response
                .text()
                .await
                .map_err(|_| no_answer("unreadable response"))?;
            txt_answer_contains(&text, expected_value).ok_or_else(|| no_answer("no DNS answer"))
        })
    }
}

/// Whether a DNS-over-HTTPS JSON response holds a TXT record equal to
/// `expected_value`. `None` when DNS did not answer: anything but the statuses
/// "no error" (0) and "no such name" (3).
fn txt_answer_contains(body: &str, expected_value: &str) -> Option<bool> {
    let json = serde_json::from_str::<serde_json::Value>(body).ok()?;
    if !matches!(json.get("Status")?.as_u64()?, 0 | 3) {
        return None;
    }
    Some(
        json.get("Answer")
            .and_then(|v| v.as_array())
            .into_iter()
            .flatten()
            .filter(|entry| entry.get("type").and_then(|v| v.as_u64()) == Some(16))
            .filter_map(|entry| entry.get("data").and_then(|v| v.as_str()))
            .any(|raw| {
                let unquoted = raw.trim().trim_matches('"').replace("\" \"", "");
                unquoted == expected_value
            }),
    )
}

fn api_router(state: ApiContext) -> Router {
    let correlation = agent_correlation_inbound::CorrelationState::new(
        agent_correlation_outbound::PgCorrelationRepository(state.db.clone()),
        state.jwt_args.clone(),
    )
    .with_program_actions(bots_outbound::action_modes::program_actions(
        &state.db,
        Arc::new(scheduled_action_outbound::PgBotSessions::new(
            state.db.clone(),
        )),
        Arc::new(scheduled_action_outbound::pg_run_log::PgRunLog::new(
            state.db.clone(),
        )),
    ));
    let owner_routes = owner::router(&state, correlation.clone());
    // `enterprise_router` applies its own state and returns a `Router`, so it is
    // built up front and merged into the stateful router once it is finished.
    let enterprise_router =
        enterprise::inbound::enterprise_router(enterprise::inbound::EnterpriseRouterState {
            service: state.enterprise.clone(),
            entity_access_service: state.entity_access_service.clone(),
            authorization_state: state.authorization_state.clone(),
        });

    let public_invites_router: Router = match load_invite_link_v2_keyring() {
        Ok(keyring) => teams_inbound::axum_router::invite_link_v2::public_invites_full_router(
            teams_inbound::axum_router::invite_link_v2::PublicInvitesRouterState {
                service: Arc::new(teams_outbound::pg_invite_link_v2::PgInviteLinkV2Store::new(
                    state.db.clone(),
                    keyring,
                )),
            },
        ),
        Err(err) => {
            tracing::error!(
                error = %err,
                "team invite v2 keyring not configured; mounting /public/invites/exchange fail-closed (503)"
            );
            unavailable_public_invites_router()
        }
    };

    let public_profiles_service = Arc::new(
        channels_core::public_profiles::PublicProfileService::new(Arc::new(
            channels_outbound::public_profiles::PgPublicProfileStore::new(state.db.clone()),
        )),
    );
    let public_profiles_router: Router = gate_public_profiles_router(
        channels_inbound::public_profiles::public_profiles_router(Arc::clone(
            &public_profiles_service,
        )),
        None,
    );
    let public_pages_router: Router =
        channels_inbound::public_profiles::public_pages_management_router_with_verifier(
            public_profiles_service,
            Arc::new(CabinetPublicProfileAuthResolver {
                authorization_state: state.authorization_state.clone(),
                account_resolver: Arc::new(crate::api::inference_keys::PgAccountIdResolver::new(
                    state.db.clone(),
                )),
            }),
            Arc::new(DohDnsTxtVerifier::new()),
        );

    let inference_keys_state = inference_keys::InferenceKeysRouterState::from_env(
        state.db.clone(),
        state.authorization_state.clone(),
    )
    .unwrap_or_else(|err| {
        tracing::error!(
            error = ?err,
            "failed to initialize inference_keys router from env; mounting fail-closed (503)"
        );
        inference_keys::InferenceKeysRouterState::unavailable(
            state.db.clone(),
            state.authorization_state.clone(),
        )
    });
    let inference_keys_router = inference_keys::router(inference_keys_state);

    let inference_usage_state = inference_usage::InferenceUsageRouterState::from_env(
        state.db.clone(),
        state.authorization_state.clone(),
    )
    .unwrap_or_else(|err| {
        tracing::error!(
            error = ?err,
            "failed to initialize inference_usage router from env; mounting fail-closed (503)"
        );
        inference_usage::InferenceUsageRouterState::unavailable(
            state.db.clone(),
            state.authorization_state.clone(),
        )
    });
    let inference_usage_router = inference_usage::router(inference_usage_state);

    let home_layouts_state = home_layouts_inbound::axum_router::HomeLayoutsRouterState::new(
        state.home_layouts_service.clone(),
        state.entity_access_service.clone(),
        state.authorization_state.clone(),
    );

    let app = Router::new()
        .merge(native_app_service_inbound::native_app_router(RouterState {
            inner: state.native_app_service.clone(),
        }))
        // Outermost on these routes: refuses any caller but an internal
        // service before a route runs.
        .nest(
            "/internal",
            internal::router().layer(rox_authorization_inbound::require_internal(
                state.authorization_state.clone(),
            )),
        )
        .nest("/permissions", permissions::router())
        .nest("/registration", registration::router())
        .nest("/login", login::router(state.clone()))
        .nest("/logout", logout::router())
        .nest("/oauth", oauth::router(state.clone()))
        .nest("/oauth2", oauth2::router())
        .nest(
            "/user",
            user::router(state.clone())
                .merge(user_language_inbound::axum_router::user_language_router(
                    user_language_inbound::axum_router::UserLanguageRouterState::new(
                        state.user_language_service.clone(),
                        state.authorization_state.clone(),
                    ),
                ))
                .merge(daily_briefs_inbound::axum_router::daily_briefs_router(
                    daily_briefs_inbound::axum_router::DailyBriefsRouterState::new(
                        state.daily_briefs_service.clone(),
                        state.authorization_state.clone(),
                    ),
                ))
                .merge(person_profile_inbound::axum_router::person_profile_router(
                    person_profile_inbound::axum_router::PersonProfileRouterState::new(
                        state.person_profile_service.clone(),
                        state.authorization_state.clone(),
                    ),
                ))
                .merge(home_layouts_inbound::axum_router::personal_home_layout_router(
                    home_layouts_state.clone(),
                ))
                .merge(home_layouts_inbound::widgets_router::home_widgets_router(
                    home_layouts_inbound::widgets_router::HomeWidgetsRouterState::new(
                        state.home_widgets_service.clone(),
                        state.authorization_state.clone(),
                    ),
                ))
                .merge(team_usage_inbound::recent_router::own_consumption_router(
                    RecentConsumptionRouterState {
                        service: state.recent_consumption_service.clone(),
                        entity_access_service: state.entity_access_service.clone(),
                        authorization_state: state.authorization_state.clone(),
                    },
                ))
                .merge(
                    workspace_layouts_inbound::axum_router::workspace_layouts_router(
                        workspace_layouts_inbound::axum_router::WorkspaceLayoutsRouterState::new(
                            state.workspace_layouts_service.clone(),
                            state.authorization_state.clone(),
                        ),
                    ),
                ),
        )
        .nest("/link", link::router(state.clone()))
        .nest("/cursor-api-key", cursor_api_key::router())
        .nest("/agents", agent_api_keys::router())
        .nest("/codex", codex::router())
        .nest("/github_issues", github_issues::router())
        .nest("/github_pull_requests", github_pull_requests::router())
        .nest("/gitlab", gitlab::router())
        .nest(
            "/team",
            teams_inbound::axum_router::teams_router(teams_inbound::axum_router::TeamRouterState {
                service: state.teams_service.clone(),
                entity_access_service: state.entity_access_service.clone(),
                authorization_state: state.authorization_state.clone(),
            })
            .merge(team_usage_inbound::axum_router::team_usage_router(
                team_usage_inbound::axum_router::TeamUsageRouterState {
                    service: state.team_usage_service.clone(),
                    entity_access_service: state.entity_access_service.clone(),
                    authorization_state: state.authorization_state.clone(),
                },
            ))
            .merge(team_usage_inbound::consumption_router::team_consumption_router(
                team_usage_inbound::consumption_router::TeamConsumptionRouterState {
                    service: state.team_consumption_service.clone(),
                    entity_access_service: state.entity_access_service.clone(),
                    authorization_state: state.authorization_state.clone(),
                },
            ))
            .merge(team_usage_inbound::recent_router::team_recent_consumption_router(
                RecentConsumptionRouterState {
                    service: state.recent_consumption_service.clone(),
                    entity_access_service: state.entity_access_service.clone(),
                    authorization_state: state.authorization_state.clone(),
                },
            ))
            .merge(home_layouts_inbound::axum_router::team_home_layout_router(
                    home_layouts_state,
                )),
        )
        .merge(team_bot_limits::router::<crate::api::context::AuthorizationService, _>())
        .merge(global_defaults::router::<crate::api::context::AuthorizationService, _>())
        .merge(hosted_runtimes_inbound::axum_router::team_router(
            computer_router_state(&state),
        ))
        .nest(
            "/team_agents",
            team_agents_inbound::axum_router::team_agents_router(
                team_agents_inbound::axum_router::TeamAgentsRouterState {
                    service: state.team_agents_service.clone(),
                    entity_access_service: state.entity_access_service.clone(),
                    authorization_state: state.authorization_state.clone(),
                },
            )
            .merge(
                team_agents_inbound::oversight_router::team_agent_oversight_router(
                    team_agents_inbound::oversight_router::TeamAgentOversightRouterState {
                        service: state.team_agent_oversight.clone(),
                        entity_access_service: state.entity_access_service.clone(),
                        authorization_state: state.authorization_state.clone(),
                    },
                ),
            )
            .merge(
                team_agents_inbound::own_costs_router::team_agent_own_costs_router(
                    team_agents_inbound::own_costs_router::TeamAgentOwnCostsRouterState {
                        service: state.team_agent_own_costs.clone(),
                        entity_access_service: state.entity_access_service.clone(),
                        authorization_state: state.authorization_state.clone(),
                    },
                ),
            )
            .merge(
                team_agents_inbound::owner_time_zone_router::team_agent_owner_time_zone_router(
                    team_agents_inbound::owner_time_zone_router::TeamAgentOwnerTimeZoneRouterState {
                        service: state.team_agent_owner_time_zone.clone(),
                        entity_access_service: state.entity_access_service.clone(),
                        authorization_state: state.authorization_state.clone(),
                    },
                ),
            ),
        )
        .merge(
            teams_inbound::axum_router::domain_notice::domain_notice_router(
                teams_inbound::axum_router::domain_notice::DomainNoticeRouterState {
                    service: state.domain_notice_service.clone(),
                    entity_access_service: state.entity_access_service.clone(),
                    authorization_state: state.authorization_state.clone(),
                },
            ),
        )
        .nest(
            "/referral",
            referral_inbound::axum_router::referral_router(
                referral_inbound::axum_router::ReferralRouterState {
                    service: state.referral_service.clone(),
                    rate_limiter: state.rate_limit_service.clone(),
                    authorization_state: state.authorization_state.clone(),
                },
            ),
        )
        .nest(
            "/gtm-invite",
            gtm_invite_inbound::axum_router::gtm_invite_router(
                gtm_invite_inbound::axum_router::GtmInviteRouterState {
                    service: state.gtm_invite_service.clone(),
                    rate_limiter: state.rate_limit_service.clone(),
                    authorization_state: state.authorization_state.clone(),
                },
            ),
        )
        .nest(
            "/system-status",
            system_status_inbound::axum_router::system_status_router(
                system_status_inbound::axum_router::SystemStatusRouterState {
                    service: state.system_status_service.clone(),
                    authorization_state: state.authorization_state.clone(),
                },
            ),
        )
        .nest("/jwt", jwt::router())
        .nest("/session", session::router(state.clone()))
        .merge(ai_billing_inbound::ai_billing_router(
            ai_billing_inbound::AiBillingRouterState {
                service: state.ai_billing_service.clone(),
                pricing: state.ai_billing_service.pricing(),
                plan_terms: state.plan_terms.clone(),
                authorization_state: state.authorization_state.clone(),
            },
        ))
        .merge(mobile_welcome_email::router(state.clone()))
        .merge(account_cabinet::router(state.clone()))
        .nest(
            "/webhooks",
            webhooks::router().layer(axum::middleware::from_fn(
                rox_middleware::connection_drop_prevention_handler,
            )),
        )
        .with_state(state);

    app.merge(enterprise_router)
        .merge(public_invites_router)
        .merge(public_profiles_router)
        .merge(public_pages_router)
        .merge(inference_keys_router)
        .merge(inference_usage_router)
        .layer(axum::middleware::from_fn_with_state(
            correlation,
            agent_correlation_inbound::propagate,
        ))
        // Owner routes wrap the same attribution check to audit its early rejections.
        .merge(owner_routes)
}

#[cfg(test)]
mod p2_4_tests {
    use std::sync::atomic::{AtomicUsize, Ordering};

    use axum::body::Body;
    use axum::http::Request as HttpRequest;
    use axum::routing::get;
    use tower::ServiceExt;

    use super::*;
    use teams_core::team_service::invite_link_v2::InviteLinkV2Keyring;

    #[tokio::test]
    async fn p2_4_public_profiles_router_returns_404_no_store_when_flag_disabled() {
        let hits = Arc::new(AtomicUsize::new(0));
        let hits_clone = Arc::clone(&hits);
        let inner = Router::new().route(
            "/public/profiles/{handle}",
            get(move || {
                let hits = Arc::clone(&hits_clone);
                async move {
                    hits.fetch_add(1, Ordering::SeqCst);
                    StatusCode::OK
                }
            }),
        );

        let mut disabled_flags = RoxAccountFlags::all_enabled();
        disabled_flags.public_profiles_enabled = false;
        let disabled_app = gate_public_profiles_router(inner.clone(), Some(disabled_flags));

        let resp = disabled_app
            .oneshot(
                HttpRequest::get("/public/profiles/alice")
                    .body(Body::empty())
                    .expect("req"),
            )
            .await
            .expect("resp");
        assert_eq!(resp.status(), StatusCode::NOT_FOUND);
        assert_eq!(
            resp.headers()
                .get(CACHE_CONTROL)
                .and_then(|v| v.to_str().ok()),
            Some("no-store")
        );
        assert_eq!(
            hits.load(Ordering::SeqCst),
            0,
            "disabled public profiles gate must not hit inner handler or database"
        );

        let enabled_app = gate_public_profiles_router(inner, Some(RoxAccountFlags::all_enabled()));
        let ok_resp = enabled_app
            .oneshot(
                HttpRequest::get("/public/profiles/alice")
                    .body(Body::empty())
                    .expect("req"),
            )
            .await
            .expect("resp");
        assert_eq!(ok_resp.status(), StatusCode::OK);
        assert_eq!(hits.load(Ordering::SeqCst), 1);
    }

    #[test]
    fn txt_answers_tell_a_missing_record_from_no_answer() {
        let found = r#"{"Status":0,"Answer":[{"type":16,"data":"\"rox-verify=rox-1\""}]}"#;
        assert_eq!(txt_answer_contains(found, "rox-verify=rox-1"), Some(true));
        assert_eq!(txt_answer_contains(found, "rox-verify=rox-2"), Some(false));
        for missing in [r#"{"Status":0}"#, r#"{"Status":3}"#] {
            assert_eq!(
                txt_answer_contains(missing, "rox-verify=rox-1"),
                Some(false)
            );
        }
        for no_answer in [r#"{"Status":2}"#, "{}", "<html>"] {
            assert_eq!(txt_answer_contains(no_answer, "rox-verify=rox-1"), None);
        }
    }

    #[tokio::test]
    async fn p2_4_invite_keyring_fails_closed_when_env_keys_missing() {
        assert!(InviteLinkV2Keyring::try_from_env_with_lookup(|_| None).is_err());
        assert!(
            InviteLinkV2Keyring::try_from_env_with_lookup(|k| {
                (k == "TEAM_INVITE_V2_HMAC_KEY").then(|| "a".repeat(64))
            })
            .is_err()
        );
        assert!(
            InviteLinkV2Keyring::try_from_env_with_lookup(|k| match k {
                "TEAM_INVITE_V2_HMAC_KEY" => Some("11".repeat(32)),
                "TEAM_INVITE_V2_ENC_KEY" => Some("22".repeat(32)),
                _ => None,
            })
            .is_ok()
        );

        let resp = unavailable_public_invites_router()
            .oneshot(
                HttpRequest::post("/public/invites/exchange")
                    .header("content-type", "application/json")
                    .body(Body::from(r#"{"code":"abc"}"#))
                    .expect("req"),
            )
            .await
            .expect("resp");
        assert_eq!(resp.status(), StatusCode::SERVICE_UNAVAILABLE);
        let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX)
            .await
            .expect("bytes");
        let body: serde_json::Value = serde_json::from_slice(&bytes).expect("json");
        assert_eq!(body["code"], "invite_keyring_unconfigured");
    }
}
