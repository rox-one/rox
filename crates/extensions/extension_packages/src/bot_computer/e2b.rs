//! Computers at E2B, from its `desktop` template.
//!
//! Its API turns them on and off; a program in each one (`envd`) runs commands
//! there, over the Connect protocol. Read in E2B's own clients, `e2b` 2.68.0
//! and `@e2b/desktop` 2.5.1, on 2027-01-01.

use super::port::{ComputerError, ComputerHost, Ran, SCREEN_HEIGHT, SCREEN_WIDTH, ScreenUse};
use base64::Engine as _;
use base64::engine::general_purpose::{STANDARD as BASE64, URL_SAFE_NO_PAD};
use reqwest::{RequestBuilder, StatusCode};
use serde::Deserialize;
use serde_json::json;
use std::collections::HashMap;
use std::sync::{Mutex, PoisonError};
use std::time::Duration;
use uuid::Uuid;

mod frames;

use frames::{Frames, RunEvent};

const API_URL: &str = "https://api.e2b.app";

/// Where commands for every computer go; headers say which one.
const ENVD_URL: &str = "https://sandbox.e2b.app";

/// The port `envd` listens on in a computer.
const ENVD_PORT: &str = "49983";

/// The port a computer serves its screen on.
const SCREEN_PORT: u16 = 6080;

/// A name that has an id and a port before it reaches that port of a computer.
const SCREEN_DOMAIN: &str = "e2b.app";

const TEMPLATE: &str = "desktop";

/// What a computer has. The price of an hour goes by these.
const CPUS: u8 = 2;
const MEMORY_MB: u16 = 2048;

/// The longest one request to E2B's API may take.
const REQUEST_LIMIT: Duration = Duration::from_secs(15);

/// The longest a desktop may take to come up.
const START_LIMIT: Duration = Duration::from_secs(18);

/// How much longer than a command may take its answer is waited for.
const ANSWER_MARGIN: Duration = Duration::from_secs(3);

/// Turns the desktop and its screen on.
const START: &str = include_str!("e2b/start.sh");

/// Gives the screen new passwords and drops everybody who watches it.
const SCREEN: &str = include_str!("e2b/screen.sh");

/// Where a computer keeps its screen's passwords.
const PASSWORDS: &str = "/home/user/.rox-screen";

/// The account at E2B the computers run in.
#[derive(Clone)]
pub struct E2bConfig {
    api_key: String,
}

impl std::fmt::Debug for E2bConfig {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("E2bConfig(..)")
    }
}

impl E2bConfig {
    /// The account of `api_key`; `None` when that can't be a key.
    #[must_use]
    pub fn new(api_key: &str) -> Option<Self> {
        let api_key = api_key.trim();
        let plain = api_key.bytes().all(|byte| byte.is_ascii_graphic());
        (!api_key.is_empty() && plain).then(|| Self {
            api_key: api_key.to_owned(),
        })
    }
}

/// The computers of one account at E2B.
pub struct E2bComputers {
    config: E2bConfig,
    client: reqwest::Client,
    api_url: String,
    envd_url: String,
    /// What opens each computer's `envd`. Read again from E2B when missing, and
    /// kept nowhere else.
    tokens: Mutex<HashMap<String, String>>,
}

impl std::fmt::Debug for E2bComputers {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str("E2bComputers(..)")
    }
}

/// A computer as E2B's API describes it.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Sandbox {
    #[serde(rename = "sandboxID")]
    id: String,
    envd_access_token: Option<String>,
}

/// A computer's id is put into addresses and headers, so it is checked first.
fn checked_id(computer: &str) -> Result<&str, ComputerError> {
    let plain = |byte: u8| byte.is_ascii_alphanumeric() || byte == b'-';
    let fits = !computer.is_empty() && computer.len() <= 64;
    if fits && computer.bytes().all(plain) {
        Ok(computer)
    } else {
        Err(ComputerError::Gone)
    }
}

/// What an answer other than success means.
fn failure_of(status: StatusCode) -> ComputerError {
    match status {
        StatusCode::NOT_FOUND => ComputerError::Gone,
        StatusCode::TOO_MANY_REQUESTS => ComputerError::Busy,
        _ => {
            // Its body isn't logged: it can quote the request.
            tracing::error!(status = status.as_u16(), "E2B refused a request");
            ComputerError::Unavailable
        }
    }
}

fn unreachable(error: reqwest::Error) -> ComputerError {
    tracing::warn!(error = %error.without_url(), "E2B doesn't answer");
    ComputerError::Unavailable
}

/// A password for the screen. VNC reads eight characters, no more.
fn new_password() -> String {
    URL_SAFE_NO_PAD.encode(rand::random::<[u8; 6]>())
}

impl E2bComputers {
    /// The computers of the account in `config`.
    pub fn new(config: E2bConfig) -> Result<Self, ComputerError> {
        Self::at(config, API_URL, ENVD_URL)
    }

    /// As [`Self::new`], with E2B somewhere else.
    pub(super) fn at(
        config: E2bConfig,
        api_url: &str,
        envd_url: &str,
    ) -> Result<Self, ComputerError> {
        let client = reqwest::Client::builder()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(60))
            .build()
            .map_err(unreachable)?;
        Ok(Self {
            config,
            client,
            api_url: api_url.to_owned(),
            envd_url: envd_url.to_owned(),
            tokens: Mutex::default(),
        })
    }

    async fn ask(&self, request: RequestBuilder) -> Result<reqwest::Response, ComputerError> {
        let answer = request
            .header("X-API-Key", &self.config.api_key)
            .timeout(REQUEST_LIMIT)
            .send()
            .await
            .map_err(unreachable)?;
        if answer.status().is_success() {
            Ok(answer)
        } else {
            Err(failure_of(answer.status()))
        }
    }

    fn remember(&self, sandbox: &Sandbox) -> Option<String> {
        let token = sandbox.envd_access_token.clone()?;
        self.tokens
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .insert(sandbox.id.clone(), token.clone());
        Some(token)
    }

    fn forget(&self, computer: &str) {
        self.tokens
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .remove(computer);
    }

    /// Ask E2B about a computer. Fails with [`ComputerError::Gone`] when it is
    /// off.
    async fn look_up(&self, computer: &str) -> Result<String, ComputerError> {
        let url = format!("{}/sandboxes/{computer}", self.api_url);
        let found = self.ask(self.client.get(url)).await;
        if matches!(found, Err(ComputerError::Gone)) {
            self.forget(computer);
        }
        let sandbox: Sandbox = found?.json().await.map_err(unreachable)?;
        self.remember(&sandbox).ok_or_else(|| {
            tracing::error!("E2B gives no access token for a computer");
            ComputerError::Unavailable
        })
    }

    async fn token(&self, computer: &str) -> Result<String, ComputerError> {
        let known = self
            .tokens
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
            .get(computer)
            .cloned();
        match known {
            Some(token) => Ok(token),
            None => self.look_up(computer).await,
        }
    }

    /// Run `script` with `arguments`, which has to succeed.
    async fn script(
        &self,
        computer: &str,
        script: &str,
        arguments: &[&str],
        wait: Duration,
    ) -> Result<(), ComputerError> {
        let mut all = vec!["-c", script, "rox"];
        all.extend_from_slice(arguments);
        let ran = self.run(computer, "/bin/bash", &all, wait, 2_000).await?;
        if ran.exit_code == Some(0) {
            return Ok(());
        }
        // Our own scripts print nothing of a person's.
        tracing::error!(
            exit_code = ran.exit_code,
            said = %String::from_utf8_lossy(&ran.stderr),
            "a computer's desktop script failed"
        );
        Err(ComputerError::Failed("the desktop didn't start".to_owned()))
    }

    async fn start(&self, computer: &str) -> Result<(), ComputerError> {
        let (width, height) = (SCREEN_WIDTH.to_string(), SCREEN_HEIGHT.to_string());
        self.script(computer, START, &[&width, &height], START_LIMIT)
            .await?;
        self.end_screens(computer).await
    }

    /// The passwords of the screen: the one to control it, and the one to look.
    async fn passwords(&self, computer: &str) -> Result<(String, String), ComputerError> {
        let ran = self
            .run(computer, "/bin/cat", &[PASSWORDS], REQUEST_LIMIT, 200)
            .await?;
        let text = String::from_utf8_lossy(&ran.stdout);
        let mut lines = text.lines();
        match (lines.next(), lines.next(), lines.next()) {
            (Some(control), Some(_), Some(view)) if ran.exit_code == Some(0) => {
                Ok((control.to_owned(), view.to_owned()))
            }
            _ => Err(ComputerError::Failed(
                "the screen has no passwords".to_owned(),
            )),
        }
    }
}

impl ComputerHost for E2bComputers {
    #[tracing::instrument(name = "bot_computer.open", skip_all, fields(%request), err)]
    async fn open(&self, request: Uuid, lifetime: Duration) -> Result<String, ComputerError> {
        let wanted = self
            .client
            .post(format!("{}/v2/sandboxes", self.api_url))
            .header("Idempotency-Key", request.to_string())
            .json(&json!({
                "templateID": TEMPLATE,
                "timeout": lifetime.as_secs(),
                "cpuCount": CPUS,
                "memoryMB": MEMORY_MB,
                "allow_internet_access": false,
            }));
        let sandbox: Sandbox = self.ask(wanted).await?.json().await.map_err(unreachable)?;
        let computer = checked_id(&sandbox.id)?.to_owned();
        // Without a token anybody with the screen's address could run commands.
        let started = if self.remember(&sandbox).is_some() {
            self.start(&computer).await
        } else {
            tracing::error!("E2B made a computer without an access token");
            Err(ComputerError::Unavailable)
        };
        if let Err(error) = started {
            // It turns itself off later if this fails.
            if let Err(error) = self.close(&computer).await {
                tracing::warn!(?error, "a computer that didn't start wasn't turned off");
            }
            return Err(error);
        }
        Ok(computer)
    }

    #[tracing::instrument(
        name = "bot_computer.run",
        skip_all,
        fields(computer, exit_code = tracing::field::Empty)
    )]
    async fn run(
        &self,
        computer: &str,
        program: &str,
        arguments: &[&str],
        wait: Duration,
        most: usize,
    ) -> Result<Ran, ComputerError> {
        let computer = checked_id(computer)?;
        let token = self.token(computer).await?;
        let body = frames::request(&json!({
            "process": {
                "cmd": program,
                "args": arguments,
                "envs": { "DISPLAY": ":0" },
            },
            "stdin": false,
        }));
        let answer = self
            .client
            .post(format!("{}/process.Process/Start", self.envd_url))
            .header("E2b-Sandbox-Id", computer)
            .header("E2b-Sandbox-Port", ENVD_PORT)
            .header("X-Access-Token", token)
            .header("Connect-Protocol-Version", "1")
            .header("Content-Type", "application/connect+json")
            .timeout(wait + ANSWER_MARGIN)
            .body(body)
            .send()
            .await
            .map_err(unreachable)?;
        if !answer.status().is_success() {
            // Nobody at the address, as for a computer that turned itself off,
            // or a token that isn't the computer's any more.
            self.forget(computer);
            self.look_up(computer).await?;
            return Err(ComputerError::Unavailable);
        }

        let ran = read_run(answer, wait, most).await?;
        tracing::Span::current().record("exit_code", ran.exit_code);
        Ok(ran)
    }

    async fn check(&self, computer: &str) -> Result<(), ComputerError> {
        self.look_up(checked_id(computer)?).await.map(drop)
    }

    async fn screen(&self, computer: &str, for_use: ScreenUse) -> Result<String, ComputerError> {
        let computer = checked_id(computer)?;
        let (control, view) = self.passwords(computer).await?;
        let password = match for_use {
            ScreenUse::View => view,
            ScreenUse::Control => control,
        };
        // After the `#`, so that it stays in the owner's app: no server, proxy
        // or log on the way sees it.
        Ok(format!(
            "wss://{SCREEN_PORT}-{computer}.{SCREEN_DOMAIN}/websockify#password={password}"
        ))
    }

    async fn end_screens(&self, computer: &str) -> Result<(), ComputerError> {
        let (control, view) = (new_password(), new_password());
        self.script(
            computer,
            SCREEN,
            &[PASSWORDS, &control, &view],
            REQUEST_LIMIT,
        )
        .await
    }

    #[tracing::instrument(name = "bot_computer.close", skip_all, fields(computer), err)]
    async fn close(&self, computer: &str) -> Result<(), ComputerError> {
        let Ok(computer) = checked_id(computer) else {
            return Ok(());
        };
        let url = format!("{}/sandboxes/{computer}", self.api_url);
        let closed = self.ask(self.client.delete(url)).await;
        match closed {
            Ok(_) | Err(ComputerError::Gone) => {
                self.forget(computer);
                Ok(())
            }
            Err(error) => Err(error),
        }
    }
}

/// Read what a program does until it ends or `wait` is over.
async fn read_run(
    mut answer: reqwest::Response,
    wait: Duration,
    most: usize,
) -> Result<Ran, ComputerError> {
    let over = tokio::time::sleep(wait);
    tokio::pin!(over);
    let mut frames = Frames::default();
    let mut ran = Ran::default();
    loop {
        let chunk = tokio::select! {
            biased;
            chunk = answer.chunk() => chunk.map_err(unreachable)?,
            () = &mut over => return Ok(ran),
        };
        let Some(chunk) = chunk else {
            // The end of a program comes before the end of the answer.
            tracing::warn!("a computer's answer broke off");
            return Err(ComputerError::Unavailable);
        };
        frames.add(&chunk);
        while let Some(event) = frames.next()? {
            match event {
                RunEvent::Printed { stdout, stderr } => {
                    ran.cut |= keep(&mut ran.stdout, &stdout, most);
                    ran.cut |= keep(&mut ran.stderr, &stderr, most);
                }
                RunEvent::Ended { exit_code } => {
                    ran.exit_code = Some(exit_code);
                    return Ok(ran);
                }
                RunEvent::Other => {}
            }
        }
    }
}

/// Add `more` to `kept` up to `most` bytes; whether some was left out.
fn keep(kept: &mut Vec<u8>, more: &[u8], most: usize) -> bool {
    let room = most.saturating_sub(kept.len()).min(more.len());
    let (fits, rest) = more.split_at(room);
    kept.extend_from_slice(fits);
    !rest.is_empty()
}

fn decoded(text: Option<&str>) -> Result<Vec<u8>, ComputerError> {
    BASE64.decode(text.unwrap_or_default()).map_err(|_| {
        tracing::error!("a computer's answer is unreadable");
        ComputerError::Unavailable
    })
}
