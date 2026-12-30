use axum::{
    Json,
    extract::{self, State},
    http::{HeaderMap, StatusCode, header::USER_AGENT},
    response::{IntoResponse, Response},
};
use chrono::Utc;
use maud::html;
use rox_cache_client::RoxCache;
use rox_middleware::tracking::ClientIp;
use rox_user_id::handle::MailboxHandle;
use tracing::Instrument;

use url::Url;

use super::sso::{is_allowed_original_url, redact_original_url_for_logging};
use crate::{
    api::{
        context::ApiContext,
        middleware::rate_limit::RATE_LIMIT_ENABLED,
        new_session::{ensure_may_sign_in, is_email_blocked},
        signup_policy::signup_forbidden_response,
        utils::default_redirect_url,
        webhooks::user::create_user_webhook::revert_unconfirmed_agent,
    },
    generate_password::generate_random_password,
    outbound::device_sign_in::profile_of_handle,
    service::owner_directory::authorize_signup,
    service::user::email_code_signup::email_code_signup_data,
    service::user::email_code_signup_ceiling::admit_new_address,
    service::user::signup_meta::SignupClickIds,
};
use fusionauth::{FusionAuthClient, error::FusionAuthClientError};
use shared_types::authentication::login::{
    request::PasswordlessRequest,
    response::{PasswordlessStartedResponse, SsoRequiredResponse},
};

/// One of `email_types::sign_in_email::SIGN_IN_SENDERS`, whose tests read it.
const OTP_EMAIL_FROM: &str = "Rox <welcome@rox.one>";

fn passwordless_return_url(email: &str) -> String {
    let mut url =
        url::Url::parse("https://app.rox.one/app/welcome").expect("static welcome URL is valid");
    url.query_pairs_mut()
        .append_pair("email", email)
        .append_pair("step", "verify");
    url.to_string()
}

fn render_passwordless_email_html(email: &str, code: &str) -> String {
    let return_url = passwordless_return_url(email);
    html! {
        (maud::DOCTYPE)
        html lang="ru" {
            head {
                meta charset="utf-8";
                meta name="viewport" content="width=device-width,initial-scale=1.0";
                title { "Ваш код для входа в Rox" }
            }
            body style="margin:0;padding:32px 16px;background-color:#e8eef6;font-family:-apple-system,BlinkMacSystemFont,'Inter','Segoe UI',Roboto,sans-serif;color:#232b35;-webkit-font-smoothing:antialiased;" {
                div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;" {
                    "Ваш одноразовый код для входа в Rox — действует 10 минут."
                }
                table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:520px;margin:0 auto;" {
                    tr {
                        td style="background-color:#ffffff;border-radius:24px;padding:32px;border:1px solid #d5dde7;box-shadow:0 12px 32px -18px rgba(35,43,53,0.18);" {
                            table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 24px;" {
                                tr {
                                    td width="52" style="vertical-align:middle;" {
                                        img src="https://app.rox.one/rox-mark.png" width="52" height="52" alt="Rox" style="display:block;width:52px;height:52px;border-radius:14px;object-fit:cover;border:1px solid #e2e8f0;";
                                    }
                                    td style="padding-left:14px;vertical-align:middle;" {
                                        p style="margin:0;font-size:18px;font-weight:600;line-height:1.2;letter-spacing:-0.02em;color:#232b35;" { "Rox" }
                                        p style="margin:3px 0 0;font-size:12px;font-weight:400;line-height:1.3;color:#6c7784;" { "Единое пространство · AI-native" }
                                    }
                                }
                            }
                            h1 style="margin:0 0 12px;font-size:24px;font-weight:600;line-height:1.25;letter-spacing:-0.02em;color:#232b35;" {
                                "Добро пожаловать в Rox"
                            }
                            p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#4b5563;" {
                                "Привет! Рады видеть вас в Rox — едином рабочем пространстве для вас, агентов и команды. Введите этот 6-значный код на экране входа, чтобы продолжить:"
                            }
                            div style="margin:0 0 24px;padding:22px 24px;border-radius:16px;background-color:#f4f7fb;border:1px solid #d5dde7;text-align:center;" {
                                p style="margin:0 0 12px;font-size:11px;font-weight:600;letter-spacing:0.12em;text-transform:uppercase;color:#6c7784;user-select:none;-webkit-user-select:none;" {
                                    "Одноразовый код входа"
                                }
                                span style="display:inline-block;padding:12px 24px;border-radius:12px;background-color:#ffffff;border:1px solid #cbd5e1;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:34px;font-weight:700;line-height:1.1;letter-spacing:0.26em;color:#232b35;user-select:all;-webkit-user-select:all;-moz-user-select:all;cursor:pointer;" { (code) }
                                p style="margin:14px 0 0;font-size:12px;line-height:1.4;color:#5a6573;user-select:none;-webkit-user-select:none;" {
                                    "Нажмите на код, чтобы быстро выделить и скопировать (⌘C / Ctrl+C)"
                                }
                            }
                            div style="margin:0 0 24px;text-align:center;" {
                                a href=(return_url) style="display:inline-block;padding:12px 24px;border-radius:9999px;background-color:#232b35;color:#ffffff;text-decoration:none;font-size:14px;font-weight:500;line-height:1.2;" {
                                    "Ввести код в Rox →"
                                }
                            }
                            p style="margin:0 0 20px;font-size:13px;line-height:1.55;color:#6c7784;" {
                                "Код действует 10 минут. Если вы не запрашивали вход в Rox, просто проигнорируйте это письмо — доступ к вашему аккаунту в безопасности."
                            }
                            div style="border-top:1px solid #e2e8f0;padding-top:16px;" {
                                p style="margin:0;font-size:12px;line-height:1.5;color:#6c7784;" {
                                    "Команда Rox · app.rox.one · welcome@rox.one"
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    .into_string()
}

/// The page a browser may be sent to once the code signs it in: one of the
/// app's own, by the same rule as every other sign-in.
pub(in crate::api) fn allowed_return_page(redirect_uri: &str) -> Option<Url> {
    let Ok(url) = Url::parse(redirect_uri) else {
        tracing::error!(
            auth_handoff_failure = "redirect_uri_rejected",
            "redirect_uri is not a URL"
        );
        return None;
    };
    if !is_allowed_original_url(&url) {
        tracing::error!(
            auth_handoff_failure = "redirect_uri_rejected",
            redirect_uri = %redact_original_url_for_logging(&url),
            "redirect_uri is not allowed"
        );
        return None;
    }
    Some(url)
}

/// The page this request's code returns to. A sign-in-only request comes from a
/// server that redeems the code itself and names its own address, where no
/// browser is sent: its code returns to the app instead.
fn requested_return_page(req: &PasswordlessRequest) -> Result<Url, (StatusCode, &'static str)> {
    match allowed_return_page(&req.redirect_uri) {
        Some(page) => Ok(page),
        None if req.existing_account_only => Ok(default_redirect_url()),
        None => Err((
            StatusCode::BAD_REQUEST,
            "provided redirect_uri is not allowed",
        )),
    }
}

/// Initiates a passwordless login
#[utoipa::path(
        post,
        operation_id = "passwordless_login",
        path = "/login/passwordless",
        responses(
            (status = 200, body = PasswordlessStartedResponse),
            (status = 202, body = SsoRequiredResponse),
            (status = 400, body=String),
            (status = 403, body=String),
            (status = 429, body=String),
            (status = 500, body=String),
        )
    )]
#[tracing::instrument(
    skip(ctx, req, headers, ip_context),
    fields(
        client_ip = %ip_context,
        fusionauth_user_id = tracing::field::Empty,
        created_user = tracing::field::Empty,
    ),
    err(Debug)
)]
pub async fn handler(
    State(ctx): State<ApiContext>,
    headers: HeaderMap,
    ip_context: ClientIp,
    extract::Json(req): extract::Json<PasswordlessRequest>,
) -> Result<Response, Response> {
    tracing::info!("passwordless_login_request");

    if !email_validator::is_valid_email(&req.email) {
        tracing::error!("invalid email");
        return Err((StatusCode::BAD_REQUEST, "invalid email").into_response());
    }

    let return_page = requested_return_page(&req).map_err(IntoResponse::into_response)?;
    let lowercase_email = req.email.to_lowercase();

    match ctx
        .auth_client
        .lookup_identity_provider(&lowercase_email)
        .await
    {
        Ok(None) => (), // There is no identity provider for the email, proceed with passwordless login
        Ok(Some(idp_id)) => {
            return Ok((StatusCode::ACCEPTED, Json(SsoRequiredResponse { idp_id })).into_response());
        }
        Err(e) => {
            tracing::error!(error=?e, "unable to lookup identity providers");
            return Err((
                StatusCode::INTERNAL_SERVER_ERROR,
                "unable to lookup identity providers",
            )
                .into_response());
        }
    };

    let blocked = is_email_blocked(&ctx.db, &lowercase_email)
        .await
        .map_err(|e| {
            tracing::error!(error=?e, "unable to get blocked email");
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                "unable to get blocked email",
            )
                .into_response()
        })?;

    if blocked {
        tracing::warn!("email is blocked");
        return Err((StatusCode::FORBIDDEN, "unable to login").into_response());
    }

    // Before the account lookup: a sign-in-only request is answered alike,
    // at once, whether or not the address has an account.
    if req.existing_account_only {
        spawn_code_for_existing_account(ctx, lowercase_email, return_page, req);
        let body = PasswordlessStartedResponse { code: None };
        return Ok((StatusCode::OK, Json(body)).into_response());
    }

    // Check if a user with this email exists through FusionAuth.
    // We may have a user that has linked an email but they don't have a FusionAuth user to handle
    // sending the passwordless login.
    match ctx.auth_client.get_user_id_by_email(&lowercase_email).await {
        Ok(fusionauth_user_id) => {
            let span = tracing::Span::current();
            span.record("fusionauth_user_id", fusionauth_user_id.as_str());
            span.record("created_user", false);
            if !req.is_agent {
                revert_unconfirmed_agent(
                    &ctx,
                    &format!("macro|{lowercase_email}"),
                    &lowercase_email,
                )
                .await;
            }
        }
        Err(e) => match e {
            FusionAuthClientError::UserDoesNotExist => {
                tracing::trace!("user does not exist, we need to create user");
                authorize_signup(&ctx.db, &ctx.signup_policy, &lowercase_email)
                        .await
                        .map_err(|denial| {
                            tracing::warn!(error=?denial, "signup policy denied passwordless user creation");
                            signup_forbidden_response()
                        })?;

                let handle = req.handle.as_deref().ok_or_else(|| {
                    (StatusCode::BAD_REQUEST, "handle is required for signup").into_response()
                })?;
                let handle = MailboxHandle::parse(handle).map_err(|_| {
                    (StatusCode::BAD_REQUEST, "invalid or reserved handle").into_response()
                })?;
                if handle_is_taken(&ctx.db, &handle, &lowercase_email)
                    .await
                    .map_err(|error| {
                        tracing::error!(?error, "unable to check mailbox handle availability");
                        (
                            StatusCode::INTERNAL_SERVER_ERROR,
                            "unable to check handle availability",
                        )
                            .into_response()
                    })?
                {
                    return Err((StatusCode::CONFLICT, "handle is already taken").into_response());
                }
                // Every request that gets this far would make an account, and
                // per-address and per-IP limits see each one once: count them
                // across the service and refuse new addresses while they run
                // far above normal sign-up traffic.
                if RATE_LIMIT_ENABLED
                    && admit_new_address(ctx.rox_cache_client.as_ref(), Utc::now())
                        .await
                        .is_refused()
                {
                    return Err(email_code_signup_paused_response());
                }

                let mut signup_data = email_code_signup_data(req.is_agent);
                SignupClickIds::from_parts(
                    header_text(&headers, "x-macro-fbp").as_deref(),
                    header_text(&headers, "x-macro-fbc").as_deref(),
                    header_text(&headers, USER_AGENT.as_str()).as_deref(),
                )
                .merge_into(&mut signup_data);

                let fusionauth_user_id = ctx
                    .auth_client
                    .create_user(
                        fusionauth::user::create::User {
                            email: (&lowercase_email).into(),
                            password: generate_random_password().into(),
                            username: Some(handle.into_string().into()),
                            data: Some(signup_data),
                        },
                        true,
                        ip_context.origin_ip(),
                    )
                    .await
                    .map_err(|e| {
                        tracing::error!(error=?e, "unable to create user");
                        (StatusCode::INTERNAL_SERVER_ERROR, "unable to create user").into_response()
                    })?;

                let span = tracing::Span::current();
                span.record("fusionauth_user_id", fusionauth_user_id.as_str());
                span.record("created_user", true);
                tracing::trace!("created new fusionauth user");
            }
            _ => {
                tracing::error!(error=?e, "unable to get user id");
                return Err((StatusCode::INTERNAL_SERVER_ERROR).into_response());
            }
        },
    }

    // The referral code rides in the code's state: an account this request
    // created is referred only once the code proves the address
    // (`GET /oauth/passwordless/{code}`).
    let code = send_code(
        &ctx.auth_client,
        &ctx.rox_cache_client,
        ctx.ses_client.as_ref(),
        Recipient::same(&lowercase_email),
        return_page.as_str(),
        req.referral_code.as_deref(),
    )
    .await
    .map_err(|e| {
        tracing::error!(error=?e, "unable to send passwordless login code");
        let message = match e {
            SendCodeError::Store(_) => "unable to set passwordless login code",
            SendCodeError::Start(_) | SendCodeError::Send(_) => {
                "unable to perform passwordless login"
            }
        };
        (StatusCode::INTERNAL_SERVER_ERROR, message).into_response()
    })?;

    // Hand the code back only when explicitly compiled for local/dev tooling
    // that needs to complete passwordless login without reading the email.
    let body = PasswordlessStartedResponse {
        code: cfg!(feature = "return_passwordless_code").then_some(code),
    };

    Ok((StatusCode::OK, Json(body)).into_response())
}

/// Whether a sign-up as `email` may not ask for `handle`: someone has claimed
/// it, or its address belongs to or is held for another person.
async fn handle_is_taken(
    db: &sqlx::PgPool,
    handle: &MailboxHandle,
    email: &str,
) -> anyhow::Result<bool> {
    Ok(
        rox_db_client::rox_user::check_username_exists(db, handle.as_str()).await?
            || rox_db_client::user::handles::signup_handle_is_held(db, handle, email).await?,
    )
}

/// What a new address is told while the email-code signup ceiling is
/// reached. Plain text: the web app shows the body as the error.
const EMAIL_CODE_SIGNUP_PAUSED: &str = "We can't create new accounts by email code right now. Please try again later, or continue with Google.";

fn email_code_signup_paused_response() -> Response {
    (StatusCode::TOO_MANY_REQUESTS, EMAIL_CODE_SIGNUP_PAUSED).into_response()
}

/// Why a sign-in code could not be started, stored or sent.
#[derive(Debug, thiserror::Error)]
enum SendCodeError {
    #[error("unable to start passwordless login")]
    Start(#[source] FusionAuthClientError),
    #[error("unable to set passwordless login code")]
    Store(#[source] anyhow::Error),
    #[error("unable to send passwordless login")]
    Send(#[source] anyhow::Error),
}

/// Whose code it is and under which address it is redeemed.
#[derive(Clone, Copy)]
pub(crate) struct Recipient<'a> {
    /// What the person typed: the code is filed under it, and the email links
    /// back to it.
    pub typed: &'a str,
    /// The address the account signs in with, where the code is sent. It
    /// differs from `typed` when the person typed their username.
    pub account_email: &'a str,
}

impl<'a> Recipient<'a> {
    pub(crate) fn same(email: &'a str) -> Self {
        Self {
            typed: email,
            account_email: email,
        }
    }
}

/// Emails a sign-in code.
pub(crate) trait SignInCodeMailer: Sync {
    fn send_code(
        &self,
        recipient: Recipient<'_>,
        code: &str,
    ) -> impl Future<Output = anyhow::Result<()>> + Send;
}

/// Rox's own message through the configured email transport (SES in dev and
/// prod, SMTP when configured), not FusionAuth's mailer.
impl SignInCodeMailer for ses_client::Ses {
    async fn send_code(&self, recipient: Recipient<'_>, code: &str) -> anyhow::Result<()> {
        let subject = format!("Ваш код для входа в Rox: {code}");
        let html = render_passwordless_email_html(recipient.typed, code);
        self.send_email(OTP_EMAIL_FROM, recipient.account_email, &subject, &html)
            .await
    }
}

/// Starts a code for an address that has an account, ties it to the address,
/// and emails it.
async fn send_code(
    auth_client: &FusionAuthClient,
    codes: &RoxCache,
    mailer: &impl SignInCodeMailer,
    recipient: Recipient<'_>,
    redirect_uri: &str,
    referral_code: Option<&str>,
) -> Result<String, SendCodeError> {
    let code = auth_client
        .start_passwordless_login(recipient.account_email, redirect_uri, referral_code)
        .await
        .map_err(SendCodeError::Start)?;
    codes
        .set_passwordless_login_code(recipient.typed, &code)
        .await
        .map_err(SendCodeError::Store)?;
    mailer
        .send_code(recipient, &code)
        .await
        .map_err(SendCodeError::Send)?;
    Ok(code)
}

/// What a sign-in-only code request did.
#[derive(Clone, Copy, Debug, Eq, PartialEq, strum::IntoStaticStr)]
#[strum(serialize_all = "snake_case")]
enum ExistingAccountCode {
    /// The address has an account, and its code was emailed.
    Sent,
    /// The address has no account: nothing was created or emailed.
    NoAccount,
}

/// Why a sign-in-only code request failed.
#[derive(Debug, thiserror::Error)]
enum ExistingAccountCodeError {
    #[error("unable to look up the account")]
    Lookup(#[source] FusionAuthClientError),
    #[error(transparent)]
    Send(#[from] SendCodeError),
}

impl ExistingAccountCodeError {
    /// The span outcome: which step failed.
    fn outcome(&self) -> &'static str {
        match self {
            Self::Lookup(_) => "lookup_failed",
            Self::Send(SendCodeError::Start(_)) => "start_failed",
            Self::Send(SendCodeError::Store(_)) => "store_failed",
            Self::Send(SendCodeError::Send(_)) => "send_failed",
        }
    }
}

/// Emails a code to `email` only if it already has an account.
async fn send_code_if_account_exists(
    auth_client: &FusionAuthClient,
    codes: &RoxCache,
    mailer: &impl SignInCodeMailer,
    recipient: Recipient<'_>,
    redirect_uri: &str,
    referral_code: Option<&str>,
) -> Result<ExistingAccountCode, ExistingAccountCodeError> {
    match auth_client
        .get_user_id_by_email(recipient.account_email)
        .await
    {
        Ok(_) => {}
        Err(FusionAuthClientError::UserDoesNotExist) => return Ok(ExistingAccountCode::NoAccount),
        Err(e) => return Err(ExistingAccountCodeError::Lookup(e)),
    }
    send_code(
        auth_client,
        codes,
        mailer,
        recipient,
        redirect_uri,
        referral_code,
    )
    .await?;
    Ok(ExistingAccountCode::Sent)
}

/// The address behind a username, which arrives as `username@rox.one`. `None`
/// when `typed` is an account's own address, names nobody, or names someone
/// who may not sign in this way: the request then ends as it would for the
/// typed address.
async fn username_owner(ctx: &ApiContext, typed: &str) -> Option<String> {
    let username = MailboxHandle::from_email_address(typed)?;
    match ctx.auth_client.get_user_id_by_email(typed).await {
        Err(FusionAuthClientError::UserDoesNotExist) => {}
        Ok(_) | Err(_) => return None,
    }
    let profile = profile_of_handle(&ctx.db, &username)
        .await
        .inspect_err(|e| tracing::error!(error=?e, "unable to look up a username"))
        .ok()??;
    let email = profile.strip_prefix("macro|").unwrap_or(&profile);
    let email = email.to_lowercase();
    let managed = ctx
        .auth_client
        .lookup_identity_provider(&email)
        .await
        .inspect_err(|_| tracing::error!("unable to look up identity providers"))
        .ok()?
        .is_some();
    let may_sign_in = !managed && ensure_may_sign_in(&ctx.db, &email).await.is_ok();
    may_sign_in.then_some(email)
}

/// Runs a sign-in-only request after it is answered, so neither the answer
/// nor how long it takes tells whether the address has an account. Shutdown
/// waits for it (`ApiContext::sign_in_code_tasks`).
fn spawn_code_for_existing_account(
    ctx: ApiContext,
    email: String,
    return_page: Url,
    req: PasswordlessRequest,
) {
    let span = tracing::info_span!(
        "auth.passwordless.existing_account_code",
        outcome = tracing::field::Empty,
    );
    ctx.sign_in_code_tasks.clone().spawn(
        async move {
            let owner = username_owner(&ctx, &email).await;
            let recipient = Recipient {
                typed: &email,
                account_email: owner.as_deref().unwrap_or(&email),
            };
            match send_code_if_account_exists(
                &ctx.auth_client,
                &ctx.rox_cache_client,
                ctx.ses_client.as_ref(),
                recipient,
                return_page.as_str(),
                req.referral_code.as_deref(),
            )
            .await
            {
                Ok(outcome) => {
                    tracing::Span::current().record("outcome", <&'static str>::from(outcome));
                    if outcome == ExistingAccountCode::Sent && !req.is_agent {
                        let email = recipient.account_email;
                        revert_unconfirmed_agent(&ctx, &format!("macro|{email}"), email).await;
                    }
                }
                Err(e) => {
                    tracing::Span::current().record("outcome", e.outcome());
                    tracing::error!(error=?e, "unable to send an existing account's sign-in code");
                }
            }
        }
        .instrument(span),
    );
}

fn header_text(headers: &HeaderMap, name: &str) -> Option<String> {
    headers
        .get(name)
        .and_then(|value| value.to_str().ok())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn passwordless_email_uses_welcome_sender_and_russian_branded_template() {
        assert_eq!(OTP_EMAIL_FROM, "Rox <welcome@rox.one>");
        assert!(email_types::sign_in_email::is_macro_sign_in_sender(
            OTP_EMAIL_FROM
        ));

        let html = render_passwordless_email_html("user@example.com", "919513");
        assert!(html.contains(r#"lang="ru""#));
        assert!(html.contains("Добро пожаловать в Rox"));
        assert!(html.contains("https://app.rox.one/rox-mark.png"));
        assert!(
            html.contains(
                "https://app.rox.one/app/welcome?email=user%40example.com&amp;step=verify"
            )
        );
        assert!(html.contains("Ввести код в Rox →"));
        assert!(html.contains("user-select:all"));
        assert!(html.contains(">919513<"));
        assert!(!html.contains("?code=919513"));
        assert!(!html.contains("/919513"));
    }
}

#[cfg(test)]
mod test;
