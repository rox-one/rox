// login via session
// generate session via refresh token
use axum::{
    Router,
    routing::{get, post},
};
use tower::ServiceBuilder;
use tower_cookies::CookieManagerLayer;

use crate::api::context::ApiContext;

use super::middleware;

pub(in crate::api) mod desktop_sign_in;
pub(in crate::api) mod session_creation;
pub(in crate::api) mod session_login;

pub fn router(state: ApiContext) -> Router<ApiContext> {
    Router::new()
        .nest("/desktop", desktop_sign_in_router(state))
        .route(
            "/login/{session_code}",
            get(session_login::handler).layer(
                ServiceBuilder::new()
                    .layer(axum::middleware::from_fn(
                        middleware::refuse_foreign_page::handler,
                    ))
                    .layer(CookieManagerLayer::new()),
            ),
        )
        .route(
            "/",
            post(session_creation::handler).layer(
                ServiceBuilder::new()
                    .layer(axum::middleware::from_fn(
                        middleware::extract_tokens::handler,
                    ))
                    .layer(CookieManagerLayer::new()),
            ),
        )
}

/// Hands a browser's sign-in to the desktop app. Programs are refused: the
/// session it starts is the person's own.
fn desktop_sign_in_router(state: ApiContext) -> Router<ApiContext> {
    Router::new()
        .route("/authorize", post(desktop_sign_in::authorize))
        .route(
            "/token",
            post(desktop_sign_in::token).layer(CookieManagerLayer::new()),
        )
        .layer(axum::middleware::from_fn_with_state(
            state.authorization_state,
            middleware::refuse_program_sign_in::handler,
        ))
}
