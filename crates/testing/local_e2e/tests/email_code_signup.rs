//! Email-code signup: a new account joins its email domain's team and counts
//! for a referral only once a code sent to that address is used and the account
//! has its passkey.

#[path = "support/http.rs"]
mod http;
#[path = "support/passkey.rs"]
mod passkey;

use std::collections::BTreeMap;

use anyhow::{Context, ensure};
use local_e2e_test_support::{LocalE2eConfig, LocalE2eServices};
use reqwest::{
    Client, RequestBuilder, StatusCode,
    header::{COOKIE, ORIGIN, SET_COOKIE},
};
use serde_json::{Value, json};
use sqlx::{PgPool, postgres::PgPoolOptions};
use uuid::Uuid;

const DEFAULT_LOCAL_DATABASE_URL: &str = "postgres://user:password@localhost:5432/roxdb";
const REDIRECT_URI: &str = "https://localhost/app";
/// Hex digits of a run's id in a handle: its random end, short enough for the 32 allowed.
const HANDLE_ID_LEN: usize = 12;
/// Part of the session cookie's name in every environment.
const ACCESS_TOKEN_COOKIE: &str = "access-token";

#[tokio::test]
#[ignore = "requires `just local-e2e-rust`"]
async fn domain_team_and_referral_wait_for_the_code_and_the_passkey() -> anyhow::Result<()> {
    let config = LocalE2eConfig::load()?;
    let services = LocalE2eServices::from_config(&config)?;
    let auth = Auth {
        http: http::http_client()?,
        url: services.authentication_url().to_owned(),
        origin: config.required("FRONTEND_ORIGIN")?.to_owned(),
    };
    let pool = connect_db(&config).await?;

    let run = Uuid::now_v7().simple().to_string();
    let referrer_email = format!("referrer-{run}@referrer-{run}.test");
    let team_domain = format!("team-{run}.test");
    let new_email = format!("new-{run}@{team_domain}");

    let referrer_code = auth.start(&referrer_email, None).await?;
    let mut referrer = auth.use_code(&referrer_email, &referrer_code).await?;
    let referrer_token = auth.add_passkey(&referrer_email, &mut referrer).await?;
    let referral_code = auth.referral_code(&referrer_token).await?;

    let team = DomainTeam::seed(&pool, &team_domain, &format!("macro|{referrer_email}")).await?;
    let verification = verify(&auth, &pool, &team, &new_email, &referral_code).await;
    let cleanup = team.cleanup(&pool).await;
    verification.and(cleanup)
}

async fn verify(
    auth: &Auth,
    pool: &PgPool,
    team: &DomainTeam,
    new_email: &str,
    referral_code: &str,
) -> anyhow::Result<()> {
    let new_user_id = format!("macro|{new_email}");
    let code = auth.start(new_email, Some(referral_code)).await?;

    let before = Observed::read(pool, team, &new_user_id).await?;
    ensure!(
        before == Observed::default(),
        "a code request alone must not join the domain team or track the referral; saw {before:?}"
    );

    let mut session = auth.use_code(new_email, &code).await?;
    let between = Observed::read(pool, team, &new_user_id).await?;
    ensure!(
        between == Observed::default(),
        "the code without a passkey must not join the domain team or track the referral; saw {between:?}"
    );

    auth.add_passkey(new_email, &mut session).await?;

    let after = Observed::read(pool, team, &new_user_id).await?;
    ensure!(
        after
            == Observed {
                team_member: true,
                referral_tracked: true,
            },
        "the code and the passkey must join the domain team and track the referral; saw {after:?}"
    );
    Ok(())
}

struct Auth {
    http: Client,
    url: String,
    /// The site address passkeys are bound to.
    origin: String,
}

/// The cookies of one browser: the server keeps the unfinished sign-up in them.
#[derive(Default)]
struct Session(BTreeMap<String, String>);

impl Session {
    fn keep(&mut self, response: &reqwest::Response) {
        for cookie in response.headers().get_all(SET_COOKIE) {
            let pair = cookie.to_str().ok().and_then(|raw| raw.split(';').next());
            if let Some((name, value)) = pair.and_then(|pair| pair.split_once('=')) {
                self.0.insert(name.to_owned(), value.to_owned());
            }
        }
    }

    fn header(&self) -> String {
        let pairs: Vec<_> = self.0.iter().map(|(k, v)| format!("{k}={v}")).collect();
        pairs.join("; ")
    }
}

impl Auth {
    /// Requests an email code for a new account; local stacks return it in the response.
    async fn start(&self, email: &str, referral_code: Option<&str>) -> anyhow::Result<String> {
        let id = Uuid::now_v7().simple().to_string();
        let handle = format!("e2e-{}", &id[id.len() - HANDLE_ID_LEN..]);
        let response = self
            .http
            .post(format!("{}/login/passwordless", self.url))
            .json(&json!({
                "email": email,
                "handle": handle,
                "redirect_uri": REDIRECT_URI,
                "referral_code": referral_code,
            }))
            .send()
            .await
            .context("passwordless start request failed")?;
        ok_json(response, "passwordless start")
            .await?
            .get("code")
            .and_then(Value::as_str)
            .map(str::to_owned)
            .context(
                "passwordless start returned no code; build auth with return_passwordless_code",
            )
    }

    /// Uses the code: a new account then still owes a passkey. It names no
    /// `Origin`, as a browser does not when a page reads from its own host: the
    /// server refuses a code from an origin it does not know, and here the site's
    /// name and the address the test calls differ.
    async fn use_code(&self, email: &str, code: &str) -> anyhow::Result<Session> {
        let mut session = Session::default();
        let request = self
            .http
            .get(format!("{}/oauth/passwordless/{code}", self.url))
            .query(&[("email", email), ("disable_redirect", "true")]);
        let body = self
            .send(request, &mut session, "passwordless callback")
            .await?;
        ensure!(
            body["pending_passkey"] == true,
            "a new account must be asked for a passkey, got: {body}"
        );
        Ok(session)
    }

    /// Registers a passkey, which opens the session, and returns its access token.
    async fn add_passkey(&self, email: &str, session: &mut Session) -> anyhow::Result<String> {
        let url = format!("{}/login/passwordless/passkey", self.url);
        let request = self
            .http
            .post(format!("{url}/challenge"))
            .header(ORIGIN, &self.origin)
            .json(&json!({ "email": email, "ceremony": "register" }));
        let challenge = self.send(request, session, "passkey challenge").await?;
        let request = self
            .http
            .post(url)
            .header(ORIGIN, &self.origin)
            .json(&passkey::registration(email, &self.origin, &challenge)?);
        self.send(request, session, "passkey registration").await?;
        session
            .0
            .iter()
            .find(|(name, _)| name.contains(ACCESS_TOKEN_COOKIE))
            .map(|(_, token)| token.clone())
            .context("passkey registration opened no session")
    }

    async fn send(
        &self,
        request: RequestBuilder,
        session: &mut Session,
        what: &str,
    ) -> anyhow::Result<Value> {
        let response = request
            .header(COOKIE, session.header())
            .send()
            .await
            .with_context(|| format!("{what} request failed"))?;
        session.keep(&response);
        ok_json(response, what).await
    }

    async fn referral_code(&self, access_token: &str) -> anyhow::Result<String> {
        let response = self
            .http
            .get(format!("{}/referral/code", self.url))
            .bearer_auth(access_token)
            .send()
            .await
            .context("referral code request failed")?;
        ok_json(response, "referral code")
            .await?
            .as_str()
            .map(str::to_owned)
            .context("referral code body is not a string")
    }
}

async fn ok_json(response: reqwest::Response, what: &str) -> anyhow::Result<Value> {
    let status = response.status();
    let body = response
        .text()
        .await
        .with_context(|| format!("{what}: unreadable body"))?;
    ensure!(status == StatusCode::OK, "{what}: {status} {body}");
    serde_json::from_str(&body).with_context(|| format!("{what}: body is not JSON: {body}"))
}

#[derive(Debug, Default, PartialEq, Eq)]
struct Observed {
    team_member: bool,
    referral_tracked: bool,
}

impl Observed {
    #[expect(
        clippy::disallowed_methods,
        reason = "local E2E assertions read the runtime stack's database"
    )]
    async fn read(pool: &PgPool, team: &DomainTeam, user_id: &str) -> anyhow::Result<Self> {
        let team_member = sqlx::query_scalar::<_, bool>(
            "SELECT EXISTS (SELECT 1 FROM team_user WHERE team_id = $1 AND user_id = $2)",
        )
        .bind(team.id)
        .bind(user_id)
        .fetch_one(pool)
        .await
        .context("failed to read team membership")?;
        let referral_tracked = sqlx::query_scalar::<_, bool>(
            r#"
            SELECT EXISTS (
                SELECT 1
                FROM referral_tracking r
                JOIN "User" u ON u.rox_user_id = r.referred_id
                WHERE u.id = $1
            )
            "#,
        )
        .bind(user_id)
        .fetch_one(pool)
        .await
        .context("failed to read referral tracking")?;
        Ok(Self {
            team_member,
            referral_tracked,
        })
    }
}

/// A team whose auto-join domain is the new account's email domain.
struct DomainTeam {
    id: Uuid,
}

impl DomainTeam {
    #[expect(
        clippy::disallowed_methods,
        reason = "local E2E fixture SQL is validated against the runtime stack"
    )]
    async fn seed(pool: &PgPool, domain: &str, owner_id: &str) -> anyhow::Result<Self> {
        let id = Uuid::now_v7();
        let mut transaction = pool.begin().await.context("failed to begin team fixture")?;
        sqlx::query(
            "INSERT INTO team (id, name, owner_id, auto_join_domain) VALUES ($1, $2, $3, $4)",
        )
        .bind(id)
        .bind(format!("Email code signup E2E {id}"))
        .bind(owner_id)
        .bind(domain)
        .execute(&mut *transaction)
        .await
        .context("failed to insert domain team")?;
        sqlx::query(
            "INSERT INTO team_user (user_id, team_id, team_role) VALUES ($1, $2, 'owner'::team_role)",
        )
        .bind(owner_id)
        .bind(id)
        .execute(&mut *transaction)
        .await
        .context("failed to add the team owner")?;
        transaction
            .commit()
            .await
            .context("failed to commit team fixture")?;
        Ok(Self { id })
    }

    #[expect(
        clippy::disallowed_methods,
        reason = "local E2E fixture SQL is validated against the runtime stack"
    )]
    async fn cleanup(&self, pool: &PgPool) -> anyhow::Result<()> {
        let mut transaction = pool.begin().await.context("failed to begin team cleanup")?;
        sqlx::query("DELETE FROM team_user WHERE team_id = $1")
            .bind(self.id)
            .execute(&mut *transaction)
            .await
            .context("failed to delete team members")?;
        sqlx::query("DELETE FROM team WHERE id = $1")
            .bind(self.id)
            .execute(&mut *transaction)
            .await
            .context("failed to delete domain team")?;
        transaction
            .commit()
            .await
            .context("failed to commit team cleanup")
    }
}

async fn connect_db(config: &LocalE2eConfig) -> anyhow::Result<PgPool> {
    let database_url = config
        .get("LOCAL_E2E_DATABASE_URL")
        .unwrap_or(DEFAULT_LOCAL_DATABASE_URL)
        .replace("@postgres:", "@localhost:");
    PgPoolOptions::new()
        .max_connections(2)
        .connect(&database_url)
        .await
        .context("failed to connect to RoxDB for the email code signup E2E")
}
