//! Tells Rox's other sites who is signed in to the app, without giving them a
//! session.
//!
//! Browsers keep one site's cookies from another, so a site sends the visitor
//! through [`start`], a page of this service, and gets them back at its own
//! fixed address. The page asks [`authorize`] for a one-time code; the site
//! trades the code and the secret it kept (PKCE) for the visitor's names at
//! [`token`]. Someone who is not signed in goes back at once with no code.
//!
//! A site learns who the visitor is and nothing more: no token leaves here,
//! and each site gets its own id for an account, so two sites cannot match
//! their visitors by it.

use axum::{
    Form, Json,
    extract::{Query, State},
    http::{HeaderMap, HeaderValue, StatusCode, header},
    response::{Html, IntoResponse, Response},
};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use rox_auth::constant::{
    ROX_HOST_REFRESH_TOKEN_COOKIE, SessionCookieScope, refresh_token_cookie_name_for,
};
use rox_authorization_inbound::{OptionalMacroAuthorizationExtractor, UserOnly, is_in_person};
use rox_cache_client::RoxCache;
use rox_db_client::user::account::AccountStatus;
use rox_env::Environment;
use sha2::{Digest, Sha256};
use shared_types::response::ErrorResponse;
use sqlx::PgPool;
use strum::IntoEnumIterator;
use tower_cookies::Cookies;
use tracing::field::Empty;
use uuid::Uuid;

use super::pkce::{CodeChallenge, answers, code_hash};
use crate::{
    api::{
        account_cabinet::shown_names,
        context::{ApiContext, AuthorizationService},
        new_session::is_email_blocked,
        utils::{default_redirect_url, generate_session_code},
    },
    service::webauthn::get_account_passkey_state_for_email,
};

#[cfg(test)]
mod test;

/// Where every site takes the visitor back.
const CALLBACK_PATH: &str = "/rox-sso";
/// rox.computer answers this one already, with its shell. A new path there takes
/// a restart of the server that holds people's running machines.
const COMPUTER_CALLBACK_PATH: &str = "/console/rox-sso";

/// The page may only run its own script and call this service, and no page may
/// frame it.
const START_PAGE_POLICY: &str = "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

const START_PAGE: &str = include_str!("site_sign_in/start.html");
const START_SCRIPT: &str = include_str!("site_sign_in/start.js");

/// The Rox sites that may ask. Adding one here is what lets it in.
#[derive(
    Clone,
    Copy,
    Debug,
    PartialEq,
    Eq,
    serde::Serialize,
    serde::Deserialize,
    strum::EnumIter,
    strum::IntoStaticStr,
    utoipa::ToSchema,
)]
#[serde(rename_all = "lowercase")]
#[strum(serialize_all = "lowercase")]
pub(in crate::api) enum Site {
    Stats,
    Status,
    Computer,
    Media,
    Directory,
    Ventures,
}

impl Site {
    fn name(self) -> &'static str {
        self.into()
    }

    fn origin(self) -> &'static str {
        match self {
            Site::Stats => "https://stats.rox.one",
            Site::Status => "https://status.rox.one",
            Site::Computer => "https://rox.computer",
            Site::Media => "https://rox.media",
            Site::Directory => "https://rox.directory",
            Site::Ventures => "https://rox.ventures",
        }
    }

    fn callback_path(self) -> &'static str {
        match self {
            Site::Computer => COMPUTER_CALLBACK_PATH,
            _ => CALLBACK_PATH,
        }
    }

    /// Only the sites with a form that asks for an email get one.
    fn sees_email(self) -> bool {
        match self {
            Site::Media | Site::Ventures => true,
            Site::Stats | Site::Status | Site::Computer | Site::Directory => false,
        }
    }

    fn asking(headers: &HeaderMap) -> Option<Self> {
        let origin = headers.get(header::ORIGIN)?.to_str().ok()?;
        Site::iter().find(|site| site.origin() == origin)
    }

    /// The account's id for this site alone.
    fn visitor_id(self, account_id: Uuid) -> String {
        let named = format!("rox-site-visitor:{}:{account_id}", self.name());
        URL_SAFE_NO_PAD.encode(Sha256::digest(named))
    }
}

/// Lets the six sites read an answer. They are left out of `rox_cors`, whose
/// origins may call every route with the person's cookies.
fn readable_by_site(headers: &HeaderMap, mut response: Response) -> Response {
    let answer = response.headers_mut();
    answer.insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    answer.append(header::VARY, HeaderValue::from_static("origin"));
    if let Some(site) = Site::asking(headers) {
        answer.insert(
            header::ACCESS_CONTROL_ALLOW_ORIGIN,
            HeaderValue::from_static(site.origin()),
        );
    }
    response
}

fn refusal(status: StatusCode, message: &'static str) -> Response {
    (
        status,
        Json(ErrorResponse {
            message: message.into(),
        }),
    )
        .into_response()
}

#[derive(serde::Serialize, serde::Deserialize, utoipa::ToSchema)]
pub(in crate::api) struct SiteSignInReady {
    /// Whether the browser sent a session with this request. `false` also when
    /// it withholds cookies from another site's page.
    signed_in: bool,
}

/// Answers a site that asks whether it may send the visitor to [`start`], so a
/// site never sends anyone to a service that is down.
#[utoipa::path(
    get,
    operation_id = "site_sign_in_ready",
    path = "/session/site/ready",
    responses((status = 200, body = SiteSignInReady))
)]
pub(in crate::api) async fn ready(cookies: Cookies, headers: HeaderMap) -> Response {
    let names = [
        ROX_HOST_REFRESH_TOKEN_COOKIE,
        refresh_token_cookie_name_for(Environment::new_or_prod(), SessionCookieScope::from_env()),
    ];
    let signed_in = names.iter().any(|name| cookies.get(name).is_some());
    readable_by_site(
        &headers,
        Json(SiteSignInReady { signed_in }).into_response(),
    )
}

#[derive(serde::Deserialize, utoipa::IntoParams)]
#[into_params(parameter_in = Query)]
pub(in crate::api) struct SiteSignInStart {
    /// The site that sends the visitor. The page's script reads the rest:
    /// `state`, `code_challenge` and `prompt`.
    client: Site,
}

/// The page a site sends the visitor through. It shows nothing unless it takes
/// long, and always goes back to the site's own address.
#[utoipa::path(
    get,
    operation_id = "site_sign_in_start",
    path = "/session/site/start",
    params(SiteSignInStart),
    responses((status = 200, content_type = "text/html"), (status = 400))
)]
pub(in crate::api) async fn start(Query(request): Query<SiteSignInStart>) -> Response {
    (
        [
            (header::CONTENT_SECURITY_POLICY, START_PAGE_POLICY),
            (header::X_FRAME_OPTIONS, "DENY"),
            (header::REFERRER_POLICY, "no-referrer"),
            (header::CACHE_CONTROL, "no-store"),
        ],
        Html(start_page(
            request.client,
            &default_redirect_url().origin().ascii_serialization(),
        )),
    )
        .into_response()
}

fn start_page(site: Site, app_origin: &str) -> String {
    START_PAGE
        .replace("{client}", site.name())
        .replace(
            "{callback}",
            &format!("{}{}", site.origin(), site.callback_path()),
        )
        .replace("{login}", &format!("{app_origin}/app/login"))
}

/// The script of [`start`].
pub(in crate::api) async fn start_script() -> Response {
    (
        [
            (header::CONTENT_TYPE, "text/javascript; charset=utf-8"),
            (header::X_CONTENT_TYPE_OPTIONS, "nosniff"),
            (header::CACHE_CONTROL, "no-cache"),
        ],
        START_SCRIPT,
    )
        .into_response()
}

/// What a code grants, kept in the cache until the site redeems it.
#[derive(serde::Serialize, serde::Deserialize)]
struct Grant {
    site: Site,
    user_id: String,
    email: String,
    code_challenge: String,
}

#[derive(serde::Deserialize, utoipa::ToSchema)]
pub(in crate::api) struct SiteSignInRequest {
    client: Site,
    /// Base64url SHA-256 of the secret the site keeps (PKCE `S256`).
    code_challenge: String,
}

#[derive(serde::Serialize, utoipa::ToSchema)]
pub(in crate::api) struct SiteSignInCode {
    /// One-time code for the site that owns the secret.
    code: String,
}

/// Issues a one-time code that tells one site who the caller is.
///
/// Takes JSON, which another site's page cannot send with the person's cookies
/// without a preflight that CORS refuses.
#[utoipa::path(
    post,
    operation_id = "site_sign_in_authorize",
    path = "/session/site/authorize",
    request_body = SiteSignInRequest,
    responses(
        (status = 200, body = SiteSignInCode),
        (status = 400, body = ErrorResponse),
        (status = 401, body = ErrorResponse),
        (status = 403, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
#[tracing::instrument(
    name = "auth.site_sign_in.authorize",
    skip_all,
    fields(site = request.client.name())
)]
pub(in crate::api) async fn authorize(
    State(ctx): State<ApiContext>,
    caller: OptionalMacroAuthorizationExtractor<AuthorizationService, UserOnly>,
    headers: HeaderMap,
    Json(request): Json<SiteSignInRequest>,
) -> Result<Json<SiteSignInCode>, Response> {
    let Some(user) = caller.authorization else {
        return Err(refusal(StatusCode::UNAUTHORIZED, "sign in first"));
    };
    if !is_in_person(&user, &headers) {
        return Err(refusal(
            StatusCode::FORBIDDEN,
            "only you can sign in to a Rox site, not a program",
        ));
    }
    if CodeChallenge::parse(&request.code_challenge).is_none() {
        return Err(refusal(StatusCode::BAD_REQUEST, "invalid code challenge"));
    }

    let email = rox_db_client::user::get::sign_in_address(&ctx.db, user.rox_user_id.as_ref())
        .await
        .map_err(|error| {
            tracing::error!(error = ?error, "unable to read the account's address");
            refusal(StatusCode::INTERNAL_SERVER_ERROR, "unable to read account")
        })?;
    let code = issue_code(
        &ctx.rox_cache_client,
        &Grant {
            site: request.client,
            user_id: user.rox_user_id.as_ref().to_owned(),
            email,
            code_challenge: request.code_challenge,
        },
    )
    .await
    .map_err(|error| {
        tracing::error!(error = ?error, "unable to store site sign-in code");
        refusal(StatusCode::INTERNAL_SERVER_ERROR, "unable to store code")
    })?;
    Ok(Json(SiteSignInCode { code }))
}

async fn issue_code(cache: &RoxCache, grant: &Grant) -> anyhow::Result<String> {
    let code = generate_session_code();
    cache
        .set_site_sign_in(&code_hash(&code), &serde_json::to_string(grant)?)
        .await?;
    Ok(code)
}

/// Sent as a form, so the browser needs no preflight.
#[derive(serde::Deserialize, utoipa::ToSchema)]
pub(in crate::api) struct SiteSignInTokenRequest {
    client: Site,
    /// The one-time code the visitor came back with.
    code: String,
    /// The secret whose hash started this sign-in.
    code_verifier: String,
}

/// Who a site's visitor is.
#[derive(Debug, PartialEq, Eq, serde::Serialize, utoipa::ToSchema)]
pub(in crate::api) struct SiteVisitor {
    /// The account's id for this site alone.
    id: String,
    /// The unique name, without `@`. Absent when the account has none yet.
    #[serde(skip_serializing_if = "Option::is_none")]
    username: Option<String>,
    /// The display name.
    name: String,
    /// The address the person chose to show, for sites whose forms ask for one.
    /// Absent when they chose none: the one they sign in with stays private.
    #[serde(skip_serializing_if = "Option::is_none")]
    email: Option<String>,
}

/// Trades a one-time code and the secret behind its challenge for the
/// visitor's names. Gives no session.
#[utoipa::path(
    post,
    operation_id = "site_sign_in_token",
    path = "/session/site/token",
    request_body(
        content = SiteSignInTokenRequest,
        content_type = "application/x-www-form-urlencoded"
    ),
    responses(
        (status = 200, body = SiteVisitor),
        (status = 400, body = ErrorResponse),
        (status = 403, body = ErrorResponse),
        (status = 500, body = ErrorResponse),
    )
)]
pub(in crate::api) async fn token(
    State(ctx): State<ApiContext>,
    headers: HeaderMap,
    Form(request): Form<SiteSignInTokenRequest>,
) -> Response {
    let visitor = redeem(&ctx.rox_cache_client, &request, async |grant| {
        let account_id = active_account(&ctx.db, &grant.email).await?;
        let names = shown_names(&ctx.db, account_id, &grant.user_id)
            .await
            .map_err(|_| RedeemError::Lookup)?;
        let email = if grant.site.sees_email() {
            ctx.shown_emails.chosen(&grant.user_id).await
        } else {
            None
        };
        Ok(SiteVisitor {
            id: grant.site.visitor_id(account_id),
            username: names.handle,
            name: names.display_name,
            email,
        })
    })
    .await;
    let response = match visitor {
        Ok(visitor) => Json(visitor).into_response(),
        Err(error) => error.into_response(),
    };
    readable_by_site(&headers, response)
}

/// The account behind `email`, unless sign-in is closed to it.
async fn active_account(db: &PgPool, email: &str) -> Result<Uuid, RedeemError> {
    let blocked = is_email_blocked(db, email).await.map_err(|error| {
        tracing::error!(error = ?error, "unable to look up blocked email for a site sign-in");
        RedeemError::Lookup
    })?;
    if blocked {
        return Err(RedeemError::AccountInactive);
    }
    let account = get_account_passkey_state_for_email(db, email)
        .await
        .map_err(|error| {
            tracing::error!(error = ?error, "unable to read account status for a site sign-in");
            RedeemError::Lookup
        })?;
    match (account.account_id, account.status) {
        (Some(id), Some(AccountStatus::Active | AccountStatus::Pending)) => Ok(id),
        _ => Err(RedeemError::AccountInactive),
    }
}

/// Why a code did not tell who the visitor is.
#[derive(Debug, thiserror::Error)]
enum RedeemError {
    #[error("unable to look up the code or its account")]
    Lookup,
    /// One answer for an unknown, expired or used code, for another site's
    /// code and for a wrong secret.
    #[error("the code or its secret is not valid")]
    Invalid,
    #[error("the account is suspended, closed or blocked")]
    AccountInactive,
}

impl IntoResponse for RedeemError {
    fn into_response(self) -> Response {
        match self {
            RedeemError::Lookup => {
                refusal(StatusCode::INTERNAL_SERVER_ERROR, "unable to look up code")
            }
            RedeemError::Invalid => refusal(StatusCode::BAD_REQUEST, "invalid code"),
            RedeemError::AccountInactive => refusal(StatusCode::FORBIDDEN, "account is inactive"),
        }
    }
}

/// Takes the code first and checks it after, so a code meets one guess at
/// most.
#[tracing::instrument(
    name = "auth.site_sign_in.redeem",
    skip_all,
    fields(site = request.client.name(), outcome = Empty)
)]
async fn redeem(
    cache: &RoxCache,
    request: &SiteSignInTokenRequest,
    describe: impl AsyncFnOnce(&Grant) -> Result<SiteVisitor, RedeemError>,
) -> Result<SiteVisitor, RedeemError> {
    let span = tracing::Span::current();

    let stored = cache
        .take_site_sign_in(&code_hash(&request.code))
        .await
        .map_err(|error| {
            span.record("outcome", "lookup_failed");
            tracing::error!(error = ?error, "unable to look up site sign-in code");
            RedeemError::Lookup
        })?;
    let Some(stored) = stored else {
        span.record("outcome", "unknown_code");
        return Err(RedeemError::Invalid);
    };
    let grant: Grant = serde_json::from_str(&stored).map_err(|_| {
        span.record("outcome", "lookup_failed");
        tracing::error!("stored site sign-in grant is unreadable");
        RedeemError::Lookup
    })?;

    if grant.site != request.client {
        span.record("outcome", "wrong_site");
        tracing::warn!("site sign-in code presented by another site");
        return Err(RedeemError::Invalid);
    }
    if !answers(&request.code_verifier, &grant.code_challenge) {
        span.record("outcome", "wrong_secret");
        tracing::warn!("site sign-in code presented with the wrong secret");
        return Err(RedeemError::Invalid);
    }

    let visitor = describe(&grant).await.inspect_err(|_| {
        span.record("outcome", "account_unavailable");
    })?;
    span.record("outcome", "signed_in");
    Ok(visitor)
}
