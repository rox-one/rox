//! Management of the bundled macrod daemon: the local agent runtime that
//! lets users run coding agents on this machine.
//!
//! The desktop app ships the `macrod` binary next to its own executable and
//! supervises it as a child process in `roxd service` mode. That mode
//! reports state changes as one JSON object per line on stdout; this module
//! folds those lines into a [`MacrodStatus`] snapshot, re-emits every change
//! to the webview as a `macrod-status` event, and exposes commands to detect
//! installed agents, start or stop the daemon, and read the snapshot.
//!
//! Once started, the daemon is kept up: an unexpected exit (a crash, a lost
//! connection, an expired pairing) restarts it with backoff until the user
//! stops it, and app launch resumes any configured daemon the user has not
//! stopped.
//!
//! GUI apps on macOS inherit launchd's minimal environment, where
//! user-installed CLIs (`claude`, `codex`, `npm`) and the credentials and
//! config their shells export are invisible. Every macrod invocation runs with
//! the user's interactive login-shell environment, so detection and agent
//! authentication match what a terminal would see.

use std::path::PathBuf;
use std::process::Stdio;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncBufReadExt as _;

/// The webview event carrying each [`MacrodStatus`] change.
const STATUS_EVENT: &str = "macrod-status";

/// The first restart delay after an unexpected exit; doubles per consecutive
/// failure up to [`RESTART_MAX_DELAY`].
const RESTART_BASE_DELAY: Duration = Duration::from_secs(1);
const RESTART_MAX_DELAY: Duration = Duration::from_secs(60);

/// How long to wait before restart attempt `attempt` (1-based).
fn restart_delay(attempt: u32) -> Duration {
    RESTART_BASE_DELAY
        .saturating_mul(1 << attempt.saturating_sub(1).min(6))
        .min(RESTART_MAX_DELAY)
}

/// Where the daemon lifecycle currently stands.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub(crate) enum MacrodPhase {
    Stopped,
    Starting,
    InstallingAdapter,
    Pairing,
    Running,
    Error,
}

impl Default for MacrodPhase {
    fn default() -> Self {
        Self::Stopped
    }
}

/// The daemon state snapshot the frontend renders from.
#[derive(Debug, Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MacrodStatus {
    pub(crate) phase: MacrodPhase,
    /// Agent preset id from the service config, e.g. `claude-code`.
    pub(crate) agent_id: Option<String>,
    /// Human-readable agent name from the service config.
    pub(crate) agent_name: Option<String>,
    /// Workspace directory sessions run in.
    pub(crate) workspace: Option<String>,
    /// Open pairing code awaiting approval, `XXXX-XXXX`.
    pub(crate) pairing_code: Option<String>,
    /// When the open pairing expires (RFC 3339).
    pub(crate) pairing_expires_at: Option<String>,
    /// The registered harness once paired.
    pub(crate) harness_id: Option<String>,
    /// The last fatal error, kept until the next start.
    pub(crate) last_error: Option<String>,
}

impl MacrodStatus {
    /// Fold one service event line into this snapshot.
    fn apply(&mut self, event: &serde_json::Value) {
        let text = |key: &str| {
            event
                .get(key)
                .and_then(serde_json::Value::as_str)
                .map(str::to_owned)
        };
        match event.get("event").and_then(serde_json::Value::as_str) {
            Some("config") => {
                self.agent_id = text("agent_id");
                self.agent_name = text("agent_name");
                self.workspace = text("workspace");
            }
            Some("installing_adapter") => self.phase = MacrodPhase::InstallingAdapter,
            Some("adapter_installed") => self.phase = MacrodPhase::Starting,
            Some("pairing") => {
                self.phase = MacrodPhase::Pairing;
                self.pairing_code = text("code");
                self.pairing_expires_at = text("expires_at");
            }
            Some("paired") => {
                self.pairing_code = None;
                self.pairing_expires_at = None;
                self.harness_id = text("harness_id");
            }
            Some("running") => {
                self.phase = MacrodPhase::Running;
                self.harness_id = text("harness_id");
            }
            Some("fatal") => {
                self.phase = MacrodPhase::Error;
                self.last_error = text("message");
            }
            _ => {}
        }
    }
}

/// The supervised daemon, managed as Tauri state.
#[derive(Default)]
pub(crate) struct MacrodState {
    inner: Arc<Mutex<Inner>>,
}

#[derive(Default)]
struct Inner {
    /// The live child; `None` once it exited or was stopped.
    child: Option<tokio::process::Child>,
    status: MacrodStatus,
    /// Increments per start so a stale reader task cannot clobber a newer run.
    generation: u64,
    /// Whether the daemon should be up: set by a start, cleared by a stop.
    /// An exit while this is set is unexpected and triggers a restart.
    wanted: bool,
    /// Consecutive restarts without reaching `running`, for backoff.
    restarts: u32,
}

fn emit_status(app: &AppHandle, status: &MacrodStatus) {
    if let Err(error) = app.emit(STATUS_EVENT, status) {
        tracing::warn!(?error, "failed to emit macrod status");
    }
}

/// Brackets the shell's `env` output, so rc-file banners are never parsed.
#[cfg(any(unix, test))]
const ENV_START: &str = "__MACRO_SHELL_ENV_START__";
#[cfg(any(unix, test))]
const ENV_END: &str = "__MACRO_SHELL_ENV_END__";

/// How long an interactive login shell may take to print its environment.
#[cfg(unix)]
const SHELL_ENV_TIMEOUT: Duration = Duration::from_secs(5);

/// Shell bookkeeping that describes the probe shell, not the user's setup.
const SHELL_ONLY_VARS: [&str; 5] = ["_", "SHLVL", "PWD", "OLDPWD", "PATH"];

/// The environment of the user's interactive login shell, resolved once:
/// what a terminal sees, including variables exported from `.zshrc` or
/// `.bashrc` that a non-interactive login shell skips. Agents read their
/// credentials and config from there (`CLAUDE_CODE_OAUTH_TOKEN`,
/// `CLAUDE_CONFIG_DIR`, `ANTHROPIC_API_KEY`, ...); without them Claude Code
/// falls back to stale stored credentials and fails to authenticate. Empty
/// when it cannot be read (non-unix, odd shells, a hung rc file).
fn login_shell_env() -> &'static [(String, String)] {
    static RESOLVED: OnceLock<Vec<(String, String)>> = OnceLock::new();
    RESOLVED.get_or_init(|| {
        #[cfg(unix)]
        {
            read_login_shell_env().unwrap_or_default()
        }
        #[cfg(not(unix))]
        {
            Vec::new()
        }
    })
}

#[cfg(unix)]
fn read_login_shell_env() -> Option<Vec<(String, String)>> {
    use std::io::Read as _;

    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/sh".to_owned());
    // `env` output is shell-agnostic (fish would join "$PATH" with spaces).
    let script = format!("echo {ENV_START}; env; echo {ENV_END}");
    let mut child = std::process::Command::new(&shell)
        .args(["-i", "-l", "-c", &script])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let mut stdout = child.stdout.take()?;
    let reader = std::thread::spawn(move || {
        let mut bytes = Vec::new();
        let _ = stdout.read_to_end(&mut bytes);
        bytes
    });
    let deadline = std::time::Instant::now() + SHELL_ENV_TIMEOUT;
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if std::time::Instant::now() < deadline => {
                std::thread::sleep(Duration::from_millis(20));
            }
            _ => {
                tracing::warn!(shell, "login shell environment timed out");
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
    let bytes = reader.join().ok()?;
    let vars = parse_shell_env(&String::from_utf8_lossy(&bytes));
    (!vars.is_empty()).then_some(vars)
}

/// Parse `env` output between the markers. A line that does not start a
/// `NAME=` assignment continues the previous value (a multi-line variable).
#[cfg(any(unix, test))]
fn parse_shell_env(output: &str) -> Vec<(String, String)> {
    let Some((_, rest)) = output.split_once(&format!("{ENV_START}\n")) else {
        return Vec::new();
    };
    let Some((body, _)) = rest.rsplit_once(ENV_END) else {
        return Vec::new();
    };
    let mut vars: Vec<(String, String)> = Vec::new();
    for line in body.lines() {
        // bash prints exported functions as `BASH_FUNC_name%%=() {`; they
        // start an entry (so their body lines don't join the previous
        // variable) that is dropped below.
        let assignment = line.split_once('=').filter(|(name, _)| {
            let name = name
                .strip_prefix("BASH_FUNC_")
                .and_then(|function| function.strip_suffix("%%"))
                .unwrap_or(name);
            !name.is_empty()
                && !name.starts_with(|c: char| c.is_ascii_digit())
                && name.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')
        });
        match (assignment, vars.last_mut()) {
            (Some((name, value)), _) => vars.push((name.to_owned(), value.to_owned())),
            (None, Some((_, value))) => {
                value.push('\n');
                value.push_str(line);
            }
            (None, None) => {}
        }
    }
    vars.retain(|(name, _)| !name.starts_with("BASH_FUNC_"));
    vars
}

/// The user's login-shell `PATH`, when the shell environment was read.
fn login_shell_path() -> Option<&'static str> {
    login_shell_env()
        .iter()
        .rev()
        .find(|(name, _)| name == "PATH")
        .map(|(_, path)| path.as_str())
        .filter(|path| !path.is_empty())
}

/// The `PATH` macrod runs with: login shell first, then this process's own,
/// then well-known install locations, deduplicated in order.
fn macrod_path_env() -> String {
    let mut directories: Vec<String> = Vec::new();
    let mut push = |value: &str| {
        for directory in std::env::split_paths(value) {
            let directory = directory.to_string_lossy().into_owned();
            if !directory.is_empty() && !directories.contains(&directory) {
                directories.push(directory);
            }
        }
    };
    if let Some(path) = login_shell_path() {
        push(path);
    }
    if let Ok(path) = std::env::var("PATH") {
        push(&path);
    }
    if let Ok(home) = std::env::var("HOME") {
        for suffix in [".local/bin", ".bun/bin", ".volta/bin", ".cargo/bin"] {
            push(&format!("{home}/{suffix}"));
        }
    }
    for directory in ["/opt/homebrew/bin", "/usr/local/bin"] {
        push(directory);
    }
    directories.join(if cfg!(windows) { ";" } else { ":" })
}

/// Whether an explicit opt-in allows falling back to the legacy `MACROD_PATH`
/// binary override when neither `ROXD_PATH` nor a bundled `roxd` is present.
fn truthy_env(value: Option<&str>) -> bool {
    value.is_some_and(|raw| {
        matches!(
            raw.trim().to_ascii_lowercase().as_str(),
            "1" | "true" | "yes" | "on"
        )
    })
}

/// Filter login-shell environment variables forwarded to the bundled `roxd`
/// daemon. Drops shell bookkeeping vars and legacy `MACROD_*` overrides so a
/// Macro installation's shell profile cannot redirect Rox Desktop's daemon to
/// Macro servers or binaries.
fn forwardable_shell_env(vars: &[(String, String)]) -> Vec<(&str, &str)> {
    vars.iter()
        .filter(|(name, _)| {
            !SHELL_ONLY_VARS.contains(&name.as_str()) && !name.starts_with("MACROD_")
        })
        .map(|(name, value)| (name.as_str(), value.as_str()))
        .collect()
}

/// Check explicit `ROXD_PATH` override first; legacy `MACROD_PATH` is only
/// honored when `allow_legacy_macrod` is explicitly opted in.
fn binary_override(
    roxd_path: Option<&str>,
    macrod_path: Option<&str>,
    allow_legacy_macrod: bool,
) -> Option<PathBuf> {
    let legacy = allow_legacy_macrod.then_some(macrod_path).flatten();
    [roxd_path, legacy]
        .into_iter()
        .flatten()
        .map(PathBuf::from)
        .find(|path| path.is_file())
}

/// Candidate paths for the bundled daemon binary, in lookup order.
fn bundled_binary_candidates(
    exe_dir: Option<&std::path::Path>,
    resource_dir: Option<&std::path::Path>,
    name: &str,
) -> Vec<PathBuf> {
    let mut candidates = Vec::with_capacity(3);
    if let Some(dir) = exe_dir {
        candidates.push(dir.join(name));
        candidates.push(dir.join("binaries").join(name));
    }
    if let Some(dir) = resource_dir {
        candidates.push(dir.join(name));
    }
    candidates
}

/// Resolve the daemon binary without silently falling back to an external
/// legacy `macrod` binary:
/// 1. Explicit `ROXD_PATH` override (when it points to a file).
/// 2. Bundled `roxd` next to this executable, under `binaries/`, or in resources.
/// 3. `roxd` on `PATH`.
/// 4. Legacy `MACROD_PATH` ONLY when `ROXD_ALLOW_LEGACY_MACROD` is explicitly truthy.
fn resolve_daemon_binary(
    roxd_override: Option<&str>,
    macrod_override: Option<&str>,
    allow_legacy_macrod: bool,
    exe_dir: Option<&std::path::Path>,
    resource_dir: Option<&std::path::Path>,
    path_env: &str,
    name: &str,
) -> Option<PathBuf> {
    if let Some(path) = binary_override(roxd_override, None, false) {
        return Some(path);
    }
    if let Some(path) = bundled_binary_candidates(exe_dir, resource_dir, name)
        .into_iter()
        .find(|path| path.is_file())
    {
        return Some(path);
    }
    if let Some(path) = std::env::split_paths(path_env)
        .map(|directory| directory.join(name))
        .find(|path| path.is_file())
    {
        return Some(path);
    }
    binary_override(None, macrod_override, allow_legacy_macrod)
}

/// Locate the roxd binary: `ROXD_PATH`, the bundled copy next to this
/// executable or under its `binaries/` directory, the resource directory,
/// `roxd` on `PATH`, and legacy `MACROD_PATH` only when explicitly opted in via
/// `ROXD_ALLOW_LEGACY_MACROD=1`.
fn macrod_binary(app: &AppHandle) -> Option<PathBuf> {
    let name = if cfg!(windows) { "roxd.exe" } else { "roxd" };
    let roxd_override = std::env::var("ROXD_PATH").ok();
    let macrod_override = std::env::var("MACROD_PATH").ok();
    let allow_legacy = truthy_env(std::env::var("ROXD_ALLOW_LEGACY_MACROD").ok().as_deref());
    let exe_dir = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(std::path::Path::to_path_buf));
    let resource_dir = app.path().resource_dir().ok();
    let path_env = macrod_path_env();
    resolve_daemon_binary(
        roxd_override.as_deref(),
        macrod_override.as_deref(),
        allow_legacy,
        exe_dir.as_deref(),
        resource_dir.as_deref(),
        &path_env,
        name,
    )
}

fn macrod_command(app: &AppHandle) -> Result<tokio::process::Command, String> {
    let binary =
        macrod_binary(app).ok_or_else(|| "roxd is not bundled with this build".to_owned())?;
    let mut command = tokio::process::Command::new(binary);
    command.envs(forwardable_shell_env(login_shell_env()));
    command.env("PATH", macrod_path_env());
    if crate::AppEnvironment::current() == crate::AppEnvironment::Development {
        // A config created by this daemon must target the dev deployment,
        // like the webview it pairs with.
        command.env("DEV_MODE", "1");
    }
    #[cfg(windows)]
    {
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    Ok(command)
}

/// Run a one-shot roxd query and parse its stdout as JSON.
async fn macrod_query(app: &AppHandle, args: &[&str]) -> Result<serde_json::Value, String> {
    let output = macrod_command(app)?
        .args(args)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true)
        .output()
        .await
        .map_err(|error| format!("could not run roxd: {error}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "roxd {} failed: {}",
            args.join(" "),
            stderr.trim().lines().last().unwrap_or("no output")
        ));
    }
    serde_json::from_slice(&output.stdout)
        .map_err(|error| format!("roxd {} returned invalid JSON: {error}", args.join(" ")))
}

/// Whether this build can run a local agent runtime, and the daemon facts the
/// setup flow pre-fills from.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MacrodSupport {
    /// Whether the bundled daemon exists on this platform and build.
    supported: bool,
    /// Suggested workspace directory for a first-time setup.
    default_workspace: Option<String>,
    /// Whether [`macrod_start`] takes an agent command: only where this app
    /// can confirm it with the person outside the webview.
    custom_agents: bool,
}

#[tauri::command]
pub(crate) fn macrod_support(app: AppHandle) -> MacrodSupport {
    let supported = macrod_binary(&app).is_some();
    let default_workspace = app
        .path()
        .home_dir()
        .ok()
        .map(|home| home.join("Rox").to_string_lossy().into_owned());
    MacrodSupport {
        supported,
        default_workspace,
        custom_agents: cfg!(any(
            target_os = "macos",
            target_os = "windows",
            target_os = "linux"
        )),
    }
}

/// The ACP agents installed on this machine, from `roxd detect-agents`.
#[tauri::command]
pub(crate) async fn macrod_detect_agents(app: AppHandle) -> Result<serde_json::Value, String> {
    macrod_query(&app, &["detect-agents"]).await
}

/// The service config's state, from `roxd inspect`.
#[tauri::command]
pub(crate) async fn macrod_inspect(app: AppHandle) -> Result<serde_json::Value, String> {
    macrod_query(&app, &["inspect"]).await
}

/// Setup choices for a first-time (or re-) configuration. All optional: a
/// plain restart of an already configured daemon passes none of them. The
/// runtime's name, ownership, and permission bypass are set on the web, not
/// here; fields an older web bundle still sends are ignored.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct MacrodStartOptions {
    agent: Option<String>,
    /// A command that starts the person's own ACP agent, instead of `agent`.
    agent_command: Option<String>,
    workspace: Option<String>,
}

/// What [`macrod_start`] fails with when the person refuses the command; the
/// webview matches on it.
const AGENT_COMMAND_DECLINED: &str = "agent-command-declined";

/// The longest text that a confirmation can show whole.
const CONFIRMABLE_MAX_CHARS: usize = 400;

/// A command or folder as the confirmation shows it, refused when the dialog
/// could show something else than what would run: line breaks, invisible or
/// direction-changing characters, or too much text.
fn confirmable(text: &str) -> Result<&str, String> {
    let text = text.trim();
    if text.is_empty() {
        return Err("it is empty".to_owned());
    }
    if text.chars().count() > CONFIRMABLE_MAX_CHARS {
        return Err(format!(
            "it is longer than {CONFIRMABLE_MAX_CHARS} characters"
        ));
    }
    // Letters of any script, but not the blank ones among them.
    let blank_letter = |c: char| {
        matches!(
            c,
            '\u{115f}' | '\u{1160}' | '\u{17b4}' | '\u{17b5}' | '\u{3164}' | '\u{ffa0}'
        )
    };
    let shown =
        |c: char| c == ' ' || c.is_ascii_graphic() || (c.is_alphanumeric() && !blank_letter(c));
    if !text.chars().all(shown) || text.contains("    ") {
        return Err("it contains characters that a dialog would not show".to_owned());
    }
    Ok(text)
}

/// How long the page may not ask again after the person refused.
const REFUSED_COOLDOWN: Duration = Duration::from_secs(10);

/// Keeps the page from wearing the person down: one question at a time, and
/// none right after a refusal.
#[derive(Default)]
struct Questions {
    open: bool,
    refused_at: Option<std::time::Instant>,
}

impl Questions {
    fn ask(&mut self, now: std::time::Instant) -> bool {
        let cooling = self
            .refused_at
            .is_some_and(|refused| now.duration_since(refused) < REFUSED_COOLDOWN);
        let may_ask = !self.open && !cooling;
        self.open |= may_ask;
        may_ask
    }

    fn answered(&mut self, allowed: bool, now: std::time::Instant) {
        self.open = false;
        self.refused_at = (!allowed).then_some(now);
    }
}

static QUESTIONS: Mutex<Questions> = Mutex::new(Questions {
    open: false,
    refused_at: None,
});

/// Ask the person, in a dialog the webview cannot draw or answer, whether to
/// run `command` in `workspace`. The page may be a bundle this app did not
/// ship with, so its word alone never starts a program of its choosing.
async fn confirm_agent_command(
    window: &tauri::Window,
    command: &str,
    workspace: &str,
) -> Result<(), String> {
    let refused = || AGENT_COMMAND_DECLINED.to_owned();
    if !QUESTIONS
        .lock()
        .expect("questions lock")
        .ask(std::time::Instant::now())
    {
        return Err(refused());
    }
    let answer = ask_to_run(
        window,
        "Run this agent on your computer?",
        format!(
            "Rox will start this command now and whenever Rox opens. It can read and change \
             your files.\n\nCommand: {command}\n\nFolder: {workspace}\n\n\
             Allow it only if you typed it yourself."
        ),
    )
    .await;
    QUESTIONS
        .lock()
        .expect("questions lock")
        .answered(answer == Ok(true), std::time::Instant::now());
    if answer? { Ok(()) } else { Err(refused()) }
}

/// The refusing button comes first, which makes it the one Enter presses: a
/// dialog that appears while the person types must not be accepted by that.
#[cfg(target_os = "macos")]
async fn ask_to_run(
    window: &tauri::Window,
    title: &str,
    description: String,
) -> Result<bool, String> {
    const RUN: &str = "Run";
    let answer = rfd::AsyncMessageDialog::new()
        .set_parent(window)
        .set_level(rfd::MessageLevel::Warning)
        .set_title(title)
        .set_description(description)
        .set_buttons(rfd::MessageButtons::OkCancelCustom(
            "Don’t Run".to_owned(),
            RUN.to_owned(),
        ))
        .show()
        .await;
    Ok(answer == rfd::MessageDialogResult::Custom(RUN.to_owned()))
}

/// As on macOS, Enter refuses. rfd cannot choose the default button here.
#[cfg(target_os = "windows")]
async fn ask_to_run(
    window: &tauri::Window,
    title: &str,
    description: String,
) -> Result<bool, String> {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{
        IDYES, MB_DEFBUTTON2, MB_ICONWARNING, MB_YESNO, MessageBoxW,
    };
    use windows::core::HSTRING;

    let owner = window
        .hwnd()
        .map_err(|error| format!("the window is gone: {error}"))?
        .0 as isize;
    let title = HSTRING::from(title);
    let description = HSTRING::from(description);
    tauri::async_runtime::spawn_blocking(move || {
        // SAFETY: both strings outlive the call, and Windows checks the owner.
        let answer = unsafe {
            MessageBoxW(
                Some(HWND(owner as *mut _)),
                &description,
                &title,
                MB_YESNO | MB_ICONWARNING | MB_DEFBUTTON2,
            )
        };
        answer == IDYES
    })
    .await
    .map_err(|error| format!("the question could not be shown: {error}"))
}

/// Uses the app's existing GTK main loop rather than rfd's separate GTK
/// thread. The refusing button is both default and focused so Enter refuses.
#[cfg(target_os = "linux")]
async fn ask_to_run(
    window: &tauri::Window,
    title: &str,
    description: String,
) -> Result<bool, String> {
    use gtk::prelude::{DialogExt as _, GtkWindowExt as _, WidgetExt as _};

    let (tx, rx) = tokio::sync::oneshot::channel::<Result<bool, String>>();
    let tx = Arc::new(Mutex::new(Some(tx)));
    let window_for_ui = window.clone();
    let title = title.to_owned();
    let result_tx = tx.clone();

    window
        .run_on_main_thread(move || {
            let parent = match window_for_ui.gtk_window() {
                Ok(parent) => parent,
                Err(error) => {
                    if let Some(sender) = result_tx.lock().expect("dialog sender lock").take() {
                        let _ = sender.send(Err(format!("the window is gone: {error}")));
                    }
                    return;
                }
            };
            let dialog = gtk::MessageDialog::builder()
                .transient_for(&parent)
                .modal(true)
                .message_type(gtk::MessageType::Warning)
                .text(&title)
                .secondary_text(&description)
                .build();
            dialog.add_button("Don’t Run", gtk::ResponseType::Cancel);
            dialog.add_button("Run", gtk::ResponseType::Accept);
            dialog.set_default_response(gtk::ResponseType::Cancel);

            let response_tx = result_tx.clone();
            dialog.connect_response(move |dialog, response| {
                if let Some(sender) = response_tx.lock().expect("dialog sender lock").take() {
                    let _ = sender.send(Ok(response == gtk::ResponseType::Accept));
                }
                dialog.close();
            });
            dialog.show_all();
            if let Some(cancel) = dialog.widget_for_response(gtk::ResponseType::Cancel) {
                cancel.grab_focus();
            }
            dialog.present();
        })
        .map_err(|error| format!("the question could not be shown: {error}"))?;

    rx.await.unwrap_or(Ok(false))
}

#[cfg(not(any(target_os = "macos", target_os = "windows", target_os = "linux")))]
async fn ask_to_run(
    _window: &tauri::Window,
    _title: &str,
    _description: String,
) -> Result<bool, String> {
    Err(
        "this app cannot confirm an agent command here; run `roxd service --agent-command` in a terminal"
            .to_owned(),
    )
}

/// What the page asks to run, once the person agreed to it. A command is
/// confirmed together with its folder, which decides what its relative
/// arguments mean, so neither changes alone afterwards.
async fn confirmed(
    app: &AppHandle,
    window: &tauri::Window,
    mut options: MacrodStartOptions,
) -> Result<MacrodStartOptions, String> {
    if let Some(command) = &options.agent_command {
        let command = confirmable(command)
            .map_err(|reason| format!("The agent command cannot be used: {reason}."))?
            .to_owned();
        let workspace = confirmable(options.workspace.as_deref().unwrap_or_default())
            .map_err(|reason| format!("The workspace folder cannot be used: {reason}."))?
            .to_owned();
        confirm_agent_command(window, &command, &workspace).await?;
        options.agent = None;
        options.agent_command = Some(command);
        options.workspace = Some(workspace);
    } else if options.agent.is_none() && options.workspace.is_some() {
        let inspection = macrod_query(app, &["inspect"]).await?;
        if inspection.get("agent_id").and_then(|id| id.as_str()) == Some("custom") {
            return Err(
                "To change the folder of your own agent, set it up again with its command."
                    .to_owned(),
            );
        }
    }
    Ok(options)
}

/// Start (or restart) the supervised daemon and remember to auto-start it on
/// the next app launch.
#[tauri::command]
pub(crate) async fn macrod_start(
    app: AppHandle,
    window: tauri::Window,
    state: tauri::State<'_, MacrodState>,
    options: MacrodStartOptions,
) -> Result<MacrodStatus, String> {
    let options = confirmed(&app, &window, options).await?;
    start(&app, &state, &options).await
}

/// Start (or restart) the supervised daemon with choices already confirmed.
async fn start(
    app: &AppHandle,
    state: &MacrodState,
    options: &MacrodStartOptions,
) -> Result<MacrodStatus, String> {
    stop_child(&state.inner).await;
    {
        let mut inner = state.inner.lock().expect("macrod state lock");
        inner.wanted = true;
        inner.restarts = 0;
    }
    set_autostart(app, true);
    let status =
        launch(app, &state.inner, options, None)?.expect("an unconditional launch always spawns");
    emit_status(app, &status);
    Ok(status)
}

/// Spawn `roxd service` and attach its readers. With `resume`, this is a
/// supervisor restart after that generation exited: it spawns nothing
/// (returns `None`) when a start or stop has happened since.
fn launch(
    app: &AppHandle,
    state: &Arc<Mutex<Inner>>,
    options: &MacrodStartOptions,
    resume: Option<u64>,
) -> Result<Option<MacrodStatus>, String> {
    let mut command = macrod_command(app)?;
    command.arg("service");
    // roxd takes one or the other; the confirmed command wins.
    if let Some(agent_command) = &options.agent_command {
        command.arg(format!("--agent-command={agent_command}"));
    } else if let Some(agent) = &options.agent {
        command.args(["--agent", agent]);
    }
    if let Some(workspace) = &options.workspace {
        command.args(["--workspace", workspace]);
    }
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);

    // Spawn under the lock so a concurrent start or stop cannot interleave
    // with a supervisor restart.
    let mut inner = state.lock().expect("macrod state lock");
    if resume.is_some_and(|generation| inner.generation != generation || !inner.wanted) {
        return Ok(None);
    }
    let mut child = command
        .spawn()
        .map_err(|error| format!("could not start roxd: {error}"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "roxd started without stdout".to_owned())?;
    if let Some(stderr) = child.stderr.take() {
        tauri::async_runtime::spawn(async move {
            let mut lines = tokio::io::BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                tracing::debug!(target: "roxd", "{line}");
            }
        });
    }
    inner.child = Some(child);
    inner.generation += 1;
    inner.status = MacrodStatus {
        phase: MacrodPhase::Starting,
        ..MacrodStatus::default()
    };
    tauri::async_runtime::spawn(read_events(
        app.clone(),
        state.clone(),
        inner.generation,
        stdout,
    ));
    Ok(Some(inner.status.clone()))
}

/// Restart the daemon once the backoff for this failure elapses, unless a
/// start or stop superseded `generation` meanwhile. A spawn failure counts as
/// another failure and schedules the next attempt.
fn schedule_restart(app: AppHandle, state: Arc<Mutex<Inner>>, generation: u64) {
    let attempt = {
        let mut inner = state.lock().expect("macrod state lock");
        inner.restarts += 1;
        inner.restarts
    };
    let delay = restart_delay(attempt);
    tracing::warn!(target: "roxd", attempt, ?delay, "macrod exited unexpectedly; restarting");
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(delay).await;
        match launch(
            &app,
            &state,
            &MacrodStartOptions::default(),
            Some(generation),
        ) {
            Ok(Some(status)) => emit_status(&app, &status),
            Ok(None) => {}
            Err(error) => {
                tracing::warn!(target: "roxd", "macrod restart failed: {error}");
                let status = {
                    let mut inner = state.lock().expect("macrod state lock");
                    if inner.generation != generation || !inner.wanted {
                        return;
                    }
                    inner.status.phase = MacrodPhase::Error;
                    inner.status.last_error = Some(error);
                    inner.status.clone()
                };
                emit_status(&app, &status);
                schedule_restart(app, state, generation);
            }
        }
    });
}

/// Whether the service ended for a reason that starting it again cannot mend,
/// such as a config that is another program's.
fn needs_action(event: &serde_json::Value) -> bool {
    event
        .get("needs_action")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(false)
}

/// Fold the service's stdout into the snapshot until it closes.
async fn read_events(
    app: AppHandle,
    inner: Arc<Mutex<Inner>>,
    generation: u64,
    stdout: tokio::process::ChildStdout,
) {
    let mut lines = tokio::io::BufReader::new(stdout).lines();
    while let Ok(Some(line)) = lines.next_line().await {
        let Ok(event) = serde_json::from_str::<serde_json::Value>(&line) else {
            tracing::warn!(target: "roxd", "unparseable service event: {line}");
            continue;
        };
        let status = {
            let mut inner = inner.lock().expect("macrod state lock");
            if inner.generation != generation {
                return;
            }
            inner.status.apply(&event);
            if needs_action(&event) {
                inner.wanted = false;
            }
            if inner.status.phase == MacrodPhase::Running {
                inner.restarts = 0;
            }
            inner.status.clone()
        };
        emit_status(&app, &status);
    }
    // stdout closed: the daemon exited. Keep an error phase so the user sees
    // why; otherwise show it as starting again, or stopped when unwanted.
    let (status, restart) = {
        let mut inner = inner.lock().expect("macrod state lock");
        if inner.generation != generation {
            return;
        }
        inner.child = None;
        if inner.status.phase != MacrodPhase::Error {
            inner.status.phase = if inner.wanted {
                MacrodPhase::Starting
            } else {
                MacrodPhase::Stopped
            };
        }
        (inner.status.clone(), inner.wanted)
    };
    emit_status(&app, &status);
    if restart {
        schedule_restart(app, inner, generation);
    }
}

/// Stop the supervised daemon and stop auto-starting it.
#[tauri::command]
pub(crate) async fn macrod_stop(
    app: AppHandle,
    state: tauri::State<'_, MacrodState>,
) -> Result<MacrodStatus, String> {
    set_autostart(&app, false);
    state.inner.lock().expect("macrod state lock").wanted = false;
    stop_child(&state.inner).await;
    let status = {
        let mut inner = state.inner.lock().expect("macrod state lock");
        inner.status = MacrodStatus::default();
        inner.status.clone()
    };
    emit_status(&app, &status);
    Ok(status)
}

/// The current snapshot, for a webview that (re)mounted after events fired.
#[tauri::command]
pub(crate) fn macrod_status(state: tauri::State<'_, MacrodState>) -> MacrodStatus {
    state
        .inner
        .lock()
        .expect("macrod state lock")
        .status
        .clone()
}

/// Kill the child synchronously; the app is exiting and cannot await.
pub(crate) fn kill_now(state: &MacrodState) {
    let child = {
        let mut inner = state.inner.lock().expect("macrod state lock");
        inner.wanted = false;
        inner.generation += 1;
        inner.child.take()
    };
    if let Some(mut child) = child {
        let _ = child.start_kill();
    }
}

/// Stop the daemon before an installer replaces its executable, which Windows
/// cannot do while it runs. Auto-start stays as the user left it, so the
/// updated app starts the daemon again.
#[cfg(windows)]
pub(crate) async fn stop_for_install(state: &MacrodState) {
    state.inner.lock().expect("macrod state lock").wanted = false;
    stop_child(&state.inner).await;
}

/// Kill the child, invalidating any reader still attached to it.
async fn stop_child(inner: &Arc<Mutex<Inner>>) {
    let child = {
        let mut inner = inner.lock().expect("macrod state lock");
        inner.generation += 1;
        inner.child.take()
    };
    if let Some(mut child) = child {
        // Closing stdin asks the service to shut down on its own; the kill is
        // the backstop for a wedged process.
        child.stdin.take();
        match tokio::time::timeout(std::time::Duration::from_secs(3), child.wait()).await {
            Ok(_) => {}
            Err(_) => {
                let _ = child.start_kill();
                let _ = child.wait().await;
            }
        }
    }
}

/// Where the auto-start marker lives: a tiny JSON file in the app's config
/// directory, read before the webview exists.
fn autostart_marker_in(directory: &std::path::Path) -> PathBuf {
    directory.join("roxd.json")
}

/// Legacy auto-start marker name from earlier desktop builds, kept as a
/// read-only fallback so an existing stop preference is still honored.
fn legacy_autostart_marker_in(directory: &std::path::Path) -> PathBuf {
    directory.join("macrod.json")
}

fn autostart_marker(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_config_dir()
        .ok()
        .map(|directory| autostart_marker_in(&directory))
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct AutostartMarker {
    autostart: bool,
}

fn set_autostart(app: &AppHandle, autostart: bool) {
    let Some(path) = autostart_marker(app) else {
        return;
    };
    if let Some(parent) = path.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let marker = AutostartMarker { autostart };
    if let Err(error) = std::fs::write(
        &path,
        serde_json::to_vec(&marker).expect("marker is plain data"),
    ) {
        tracing::warn!(?error, "failed to persist roxd autostart marker");
    }
}

/// Whether the user explicitly stopped the daemon in `config_dir`. Reads
/// `roxd.json` first and falls back to the legacy `macrod.json` only if
/// `roxd.json` does not exist yet.
fn stopped_by_user_in(config_dir: &std::path::Path) -> bool {
    let primary = autostart_marker_in(config_dir);
    let path = if primary.exists() {
        primary
    } else {
        legacy_autostart_marker_in(config_dir)
    };
    std::fs::read(path)
        .ok()
        .and_then(|raw| serde_json::from_slice::<AutostartMarker>(&raw).ok())
        .is_some_and(|marker| !marker.autostart)
}

/// Whether the user explicitly stopped the daemon. Only a stop opts out of
/// auto-start; a missing or unreadable marker does not.
fn stopped_by_user(app: &AppHandle) -> bool {
    app.path()
        .app_config_dir()
        .ok()
        .is_some_and(|directory| stopped_by_user_in(&directory))
}

/// At app launch: resume the daemon whenever a config exists and the user has
/// not stopped it, so agents are reachable without opening settings. A config
/// whose credential lapsed re-pairs, and the webview asks the user before approving the new code.
pub(crate) fn autostart(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        if stopped_by_user(&app) || macrod_binary(&app).is_none() {
            return;
        }
        let configured = match macrod_query(&app, &["inspect"]).await {
            Ok(inspection) => inspection
                .get("exists")
                .and_then(serde_json::Value::as_bool)
                .unwrap_or(false),
            Err(error) => {
                tracing::warn!(target: "roxd", "autostart inspect failed: {error}");
                false
            }
        };
        if !configured {
            return;
        }
        let state = app.state::<MacrodState>();
        if let Err(error) = start(&app, &state, &MacrodStartOptions::default()).await {
            tracing::warn!(target: "roxd", "autostart failed: {error}");
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_failure_the_person_has_to_end_stops_the_restarts() {
        let event = |text| serde_json::from_str(text).expect("JSON");
        assert!(needs_action(&event(
            r#"{"event":"fatal","message":"not a Rox settings file","needs_action":true}"#
        )));
        assert!(!needs_action(&event(
            r#"{"event":"fatal","message":"offline"}"#
        )));
        assert!(!needs_action(&event(
            r#"{"event":"running","harness_id":"x"}"#
        )));
    }

    #[test]
    fn restart_delay_doubles_up_to_the_cap() {
        let seconds: Vec<u64> = (1..=9).map(|n| restart_delay(n).as_secs()).collect();
        assert_eq!(seconds, [1, 2, 4, 8, 16, 32, 60, 60, 60]);
        assert_eq!(restart_delay(u32::MAX), RESTART_MAX_DELAY);
    }

    #[test]
    fn shell_env_skips_banners_and_keeps_multiline_values() {
        let output = format!(
            "Welcome! PATH=/banner\n{ENV_START}\nPATH=/usr/bin:/bin\n\
             CLAUDE_CODE_OAUTH_TOKEN=token\nNOTE=line one\nline two\n\
             BASH_FUNC_greet%%=() {{  echo hi\n}}\nEMPTY=\n{ENV_END}\nbye\n"
        );
        assert_eq!(
            parse_shell_env(&output),
            [
                ("PATH".to_owned(), "/usr/bin:/bin".to_owned()),
                ("CLAUDE_CODE_OAUTH_TOKEN".to_owned(), "token".to_owned()),
                ("NOTE".to_owned(), "line one\nline two".to_owned()),
                ("EMPTY".to_owned(), String::new()),
            ]
        );
    }

    #[test]
    fn only_a_command_the_dialog_shows_whole_can_be_confirmed() {
        assert_eq!(
            confirmable("  /opt/агент acp --mode 'a b' "),
            Ok("/opt/агент acp --mode 'a b'")
        );
        for hidden in [
            "",
            "agent\nrm -rf x",
            "agent\tacp",
            "agent \u{202e}pca",
            "agent\u{200b} acp",
            "agent acp          && other",
            "agent\u{3164}.js",
            "agent\u{2800}.js",
            "agent\u{fe0f}.js",
        ] {
            assert!(confirmable(hidden).is_err(), "{hidden:?}");
        }
        assert!(confirmable(&"a".repeat(CONFIRMABLE_MAX_CHARS + 1)).is_err());
    }

    #[test]
    fn the_page_asks_one_question_at_a_time_and_none_after_a_refusal() {
        let start = std::time::Instant::now();
        let mut questions = Questions::default();
        assert!(questions.ask(start));
        assert!(!questions.ask(start), "one is open");
        questions.answered(false, start);
        assert!(!questions.ask(start + REFUSED_COOLDOWN / 2));
        assert!(questions.ask(start + REFUSED_COOLDOWN));
        questions.answered(true, start + REFUSED_COOLDOWN);
        assert!(questions.ask(start + REFUSED_COOLDOWN));
    }

    #[test]
    fn shell_env_without_markers_is_empty() {
        assert!(parse_shell_env("PATH=/usr/bin\n").is_empty());
    }

    #[test]
    fn legacy_macrod_path_is_ignored_without_explicit_opt_in_and_bundled_roxd_wins() {
        let dir = tempfile::tempdir().expect("tempdir");
        let exe_dir = dir.path().join("bin");
        let resource_dir = dir.path().join("resources");
        std::fs::create_dir_all(&exe_dir).expect("exe dir");
        std::fs::create_dir_all(&resource_dir).expect("resource dir");

        let roxd_override = dir.path().join("custom-roxd");
        let bundled_roxd = exe_dir.join("roxd");
        let legacy_bin = dir.path().join("legacy-daemon");
        std::fs::write(&roxd_override, b"").expect("write roxd override");
        std::fs::write(&bundled_roxd, b"").expect("write bundled roxd");
        std::fs::write(&legacy_bin, b"").expect("write legacy daemon");
        let missing = dir.path().join("missing");

        // Explicit ROXD_PATH always wins.
        assert_eq!(
            resolve_daemon_binary(
                roxd_override.to_str(),
                legacy_bin.to_str(),
                true,
                Some(&exe_dir),
                Some(&resource_dir),
                "",
                "roxd",
            ),
            Some(roxd_override.clone())
        );

        // Bundled roxd always wins over legacy MACROD_PATH even if legacy opt-in is set.
        assert_eq!(
            resolve_daemon_binary(
                missing.to_str(),
                legacy_bin.to_str(),
                true,
                Some(&exe_dir),
                Some(&resource_dir),
                "",
                "roxd",
            ),
            Some(bundled_roxd)
        );

        // Without bundled roxd or PATH roxd, legacy MACROD_PATH is ignored unless explicitly opted in.
        let empty_dir = dir.path().join("empty");
        std::fs::create_dir_all(&empty_dir).expect("empty dir");
        assert_eq!(
            resolve_daemon_binary(
                None,
                legacy_bin.to_str(),
                false,
                Some(&empty_dir),
                None,
                "",
                "roxd",
            ),
            None
        );
        assert_eq!(
            resolve_daemon_binary(
                None,
                legacy_bin.to_str(),
                true,
                Some(&empty_dir),
                None,
                "",
                "roxd",
            ),
            Some(legacy_bin)
        );
    }

    #[test]
    fn shell_env_forwarding_strips_legacy_macrod_variables() {
        let env = vec![
            ("PATH".to_owned(), "/usr/bin".to_owned()),
            ("CLAUDE_CODE_OAUTH_TOKEN".to_owned(), "tok".to_owned()),
            ("ROXD_PATH".to_owned(), "/opt/rox/roxd".to_owned()),
            ("MACROD_PATH".to_owned(), "/opt/other/macrod".to_owned()),
            (
                "MACROD_UPDATE_SOURCE".to_owned(),
                "https://other.example/releases".to_owned(),
            ),
            ("MACROD_NO_AUTO_START".to_owned(), "1".to_owned()),
        ];
        assert_eq!(
            forwardable_shell_env(&env),
            vec![
                ("CLAUDE_CODE_OAUTH_TOKEN", "tok"),
                ("ROXD_PATH", "/opt/rox/roxd"),
            ]
        );
    }

    #[test]
    fn autostart_marker_prefers_roxd_json_with_legacy_fallback() {
        let dir = tempfile::tempdir().expect("tempdir");
        assert!(!stopped_by_user_in(dir.path()));

        // Legacy macrod.json opt-out is still honored until roxd.json is written.
        std::fs::write(
            legacy_autostart_marker_in(dir.path()),
            br#"{"autostart":false}"#,
        )
        .expect("write legacy marker");
        assert!(stopped_by_user_in(dir.path()));

        // Once roxd.json exists, it takes precedence over legacy macrod.json.
        std::fs::write(autostart_marker_in(dir.path()), br#"{"autostart":true}"#)
            .expect("write roxd marker");
        assert!(!stopped_by_user_in(dir.path()));
    }

    #[test]
    fn bundled_binary_candidates_check_exe_dir_binaries_then_resources() {
        let exe_dir = std::path::Path::new("/app/bin");
        let resource_dir = std::path::Path::new("/app/resources");
        assert_eq!(
            bundled_binary_candidates(Some(exe_dir), Some(resource_dir), "roxd"),
            vec![
                PathBuf::from("/app/bin/roxd"),
                PathBuf::from("/app/bin/binaries/roxd"),
                PathBuf::from("/app/resources/roxd"),
            ]
        );
        assert_eq!(
            bundled_binary_candidates(None, Some(resource_dir), "roxd.exe"),
            vec![PathBuf::from("/app/resources/roxd.exe")]
        );
    }
}
