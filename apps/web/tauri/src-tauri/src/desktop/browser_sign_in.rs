//! Signs the app in with the session the person already has in their browser
//! (RFC 8252). Opens the website's desktop sign-in page in the system browser
//! and waits on a loopback port for the one-time code that page sends back.
//!
//! The code passes through here to the page that asked, which alone holds the
//! secret that redeems it. Nothing here reads the browser's own storage.

use std::io;
use std::sync::Mutex;
use std::time::Duration;

use serde::Serialize;
use tauri::{AppHandle, Manager as _, State};
use tauri_plugin_opener::OpenerExt as _;
use tokio::io::{AsyncReadExt as _, AsyncWriteExt as _};
use tokio::net::{TcpListener, TcpStream};
use tokio::task::JoinSet;
use tokio_util::sync::CancellationToken;
use url::Url;

use super::main_window;
use crate::AppRuntime;

#[cfg(test)]
mod test;

/// How long the person has to finish in the browser, signing in there included.
const SIGN_IN_TIMEOUT: Duration = Duration::from_secs(10 * 60);

/// How long one connection may take to send its request. Browsers open spare
/// connections that never send one.
const REQUEST_TIMEOUT: Duration = Duration::from_secs(5);

/// The callback carries a code and a state; anything longer is not ours.
const MAX_REQUEST_BYTES: usize = 8 * 1024;

const CALLBACK_PATH: &str = "/callback";

/// The sign-in waiting for the browser, if any.
#[derive(Default)]
pub(crate) struct BrowserSignIn {
    current: Mutex<CancellationToken>,
}

impl BrowserSignIn {
    /// Ends the sign-in in progress and returns the token of the next one.
    fn replace(&self) -> CancellationToken {
        let next = CancellationToken::new();
        let mut current = self
            .current
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner);
        std::mem::replace(&mut *current, next.clone()).cancel();
        next
    }
}

/// Why the browser returned no code. The page reads the serialized name.
#[derive(Debug, thiserror::Error, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum BrowserSignInError {
    #[error("the sign-in page is not a web address")]
    InvalidPage,
    #[error("unable to listen for the browser")]
    Listen,
    #[error("unable to open the browser")]
    OpenBrowser,
    #[error("the sign-in was canceled")]
    Canceled,
    #[error("the browser did not answer in time")]
    TimedOut,
}

/// Opens `page_url` in the system browser and returns the code it sends back
/// with the same `state`. A newer call cancels this one.
#[tauri::command]
#[tracing::instrument(name = "auth.browser_sign_in", skip_all, err)]
pub(crate) async fn sign_in_with_browser(
    app: AppHandle<AppRuntime>,
    sign_in: State<'_, BrowserSignIn>,
    page_url: Url,
    state: String,
) -> Result<String, BrowserSignInError> {
    if !matches!(page_url.scheme(), "https" | "http") {
        return Err(BrowserSignInError::InvalidPage);
    }
    let canceled = sign_in.replace();

    let listen_failed = |error: io::Error| {
        tracing::error!(?error, "unable to listen for the browser sign-in");
        BrowserSignInError::Listen
    };
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .await
        .map_err(listen_failed)?;
    let port = listener.local_addr().map_err(listen_failed)?.port();

    app.opener()
        .open_url(with_callback(&page_url, &state, port), None::<&str>)
        .map_err(|_| BrowserSignInError::OpenBrowser)?;

    let done = done_page(&page_url);
    let code = tokio::select! {
        code = receive_code(&listener, &state, &done) => code.map_err(listen_failed)?,
        () = canceled.cancelled() => return Err(BrowserSignInError::Canceled),
        () = tokio::time::sleep(SIGN_IN_TIMEOUT) => return Err(BrowserSignInError::TimedOut),
    };
    main_window::reveal(&app);
    Ok(code)
}

/// Stops waiting for the browser, such as when the person signed in another way.
#[tauri::command]
pub(crate) fn cancel_browser_sign_in(sign_in: State<'_, BrowserSignIn>) {
    sign_in.replace();
}

/// Stops waiting when the page that asked is gone, and with it the secret that
/// makes the code usable: the browser would otherwise report a sign-in that
/// never happened.
pub(crate) fn on_document_lost(app: &AppHandle<AppRuntime>, label: &str) {
    if label == super::activity::MAIN {
        app.state::<BrowserSignIn>().replace();
    }
}

/// The page to open: it learns only the port, never an address to send to.
fn with_callback(page_url: &Url, state: &str, port: u16) -> String {
    let mut url = page_url.clone();
    url.query_pairs_mut()
        .append_pair("state", state)
        .append_pair("port", &port.to_string());
    url.into()
}

/// Where the browser's tab goes once it has handed the code over.
fn done_page(page_url: &Url) -> Url {
    let mut url = page_url.clone();
    url.set_query(Some("done=1"));
    url.set_fragment(None);
    url
}

/// Serves the loopback port until a request brings a code with `state`.
async fn receive_code(listener: &TcpListener, state: &str, done: &Url) -> io::Result<String> {
    // Connections are served side by side, so a silent one delays nothing.
    let mut connections = JoinSet::new();
    loop {
        tokio::select! {
            accepted = listener.accept() => {
                let (stream, _) = accepted?;
                let (state, done) = (state.to_owned(), done.clone());
                connections.spawn(async move {
                    tokio::time::timeout(REQUEST_TIMEOUT, answer(stream, &state, &done)).await
                });
            }
            Some(answered) = connections.join_next() => {
                if let Ok(Ok(Ok(Some(code)))) = answered {
                    return Ok(code);
                }
            }
        }
    }
}

/// Answers one request, returning its code when it is the awaited callback.
async fn answer(mut stream: TcpStream, state: &str, done: &Url) -> io::Result<Option<String>> {
    let head = read_head(&mut stream).await?;
    let code = callback_code(&head, state);
    let response = match code {
        // `no-referrer` and `no-store`: the address holds the code.
        Some(_) => format!(
            "HTTP/1.1 303 See Other\r\nLocation: {done}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
        ),
        None => "HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".into(),
    };
    // The code counts even when the tab is closed before it reads the answer.
    let answered = async {
        stream.write_all(response.as_bytes()).await?;
        stream.shutdown().await
    }
    .await;
    if let Err(error) = answered {
        tracing::debug!(?error, "browser left before the sign-in answer");
    }
    Ok(code)
}

/// Reads up to the blank line that ends a request's headers.
async fn read_head(stream: &mut TcpStream) -> io::Result<String> {
    let mut head = Vec::new();
    let mut chunk = [0; 1024];
    while head.len() < MAX_REQUEST_BYTES && !head.windows(4).any(|end| end == b"\r\n\r\n") {
        let read = stream.read(&mut chunk).await?;
        if read == 0 {
            break;
        }
        head.extend(chunk.iter().take(read));
    }
    Ok(String::from_utf8_lossy(&head).into_owned())
}

/// The code of a `GET /callback?code=…&state=…` request whose state matches.
/// Any page can reach a loopback port, so a request without the state that
/// only the opened page was given is ignored.
fn callback_code(head: &str, state: &str) -> Option<String> {
    let mut request_line = head.lines().next()?.split(' ');
    if request_line.next() != Some("GET") {
        return None;
    }
    let target = request_line.next()?;
    let url = Url::parse("http://127.0.0.1").ok()?.join(target).ok()?;
    if url.path() != CALLBACK_PATH {
        return None;
    }
    let value = |name: &str| {
        url.query_pairs()
            .find_map(|(key, value)| (key == name).then(|| value.into_owned()))
            .filter(|value| !value.is_empty())
    };
    if value("state")? != state {
        return None;
    }
    value("code")
}
