//! Supported ACP agents and the local commands needed to launch them.

mod claude_code;
mod codex;
#[cfg(unix)]
mod herdr_tui;
mod hermes;
mod npm_adapter;
mod omp;
mod open_claw;
mod open_code;
mod registry;

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use crate::config::Harness;

pub use npm_adapter::AdapterInstall;

#[cfg(test)]
mod test;

mod environment {
    rox_env_var::maybe_env_var! {
        pub struct Home;
    }
    // Windows sets no `HOME`; this is its home directory.
    #[cfg(windows)]
    rox_env_var::maybe_env_var! {
        pub struct Userprofile;
    }
}

static PRESETS: &[&dyn AgentPreset] = &[
    #[cfg(unix)]
    &herdr_tui::HerdrTui(crate::herdr::acp_agent::TuiAgent::Claude),
    #[cfg(unix)]
    &herdr_tui::HerdrTui(crate::herdr::acp_agent::TuiAgent::Codex),
    &hermes::Hermes,
    &claude_code::ClaudeCode,
    &codex::Codex,
    &open_claw::OpenClaw,
    &open_code::OpenCode,
    &omp::Omp,
];

/// Every known agent: the presets, then the ACP registry's agents.
fn presets() -> impl Iterator<Item = &'static dyn AgentPreset> {
    PRESETS.iter().copied().chain(
        registry::AGENTS
            .iter()
            .map(|agent| agent as &'static dyn AgentPreset),
    )
}

/// Name of an agent launched by a command the user typed.
const CUSTOM_NAME: &str = "Custom command";

/// A command and arguments that start an ACP agent.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LaunchSpec {
    /// Command resolved through the daemon's `PATH` when a session starts.
    pub command: String,
    /// Arguments passed to the command.
    pub args: Vec<String>,
    /// Environment the agent needs on top of the daemon's own.
    pub env: BTreeMap<String, String>,
}

impl LaunchSpec {
    fn new(command: &str, args: impl IntoIterator<Item = &'static str>) -> Self {
        Self {
            command: command.to_owned(),
            args: args.into_iter().map(str::to_owned).collect(),
            env: BTreeMap::new(),
        }
    }

    fn with_env(mut self, name: &str, value: &Path) -> Self {
        self.env
            .insert(name.to_owned(), value.to_string_lossy().into_owned());
        self
    }
}

/// A supported agent whose complete launch requirements are installed.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DetectedAgent {
    /// Typed preset identity used by the UI.
    pub kind: AgentKind,
    /// Human-readable agent name.
    pub name: &'static str,
    /// Launch configuration to persist when selected.
    pub launch: LaunchSpec,
    /// Short explanation for adapter-backed launchers.
    pub note: Option<&'static str>,
    /// What must be installed before `launch` can run, when anything must.
    pub install: Option<AdapterInstall>,
}

impl DetectedAgent {
    /// The name inside its group, where "in herdr" goes without saying.
    pub fn short_name(&self) -> &'static str {
        match self.kind {
            AgentKind::HerdrClaude => "Claude Code",
            AgentKind::HerdrCodex => "Codex",
            _ => self.name,
        }
    }

    /// What to call the agent where only its name is shown: a custom command
    /// goes by its program's name, `my-agent` for `/opt/bin/my-agent --acp`.
    pub fn display_name(&self) -> String {
        if self.kind != AgentKind::Custom {
            return self.name.to_owned();
        }
        Path::new(&self.launch.command).file_stem().map_or_else(
            || self.name.to_owned(),
            |program| program.to_string_lossy().into_owned(),
        )
    }

    /// The installation still to run before `launch` works, if any.
    pub fn pending_install(&self) -> Option<&AdapterInstall> {
        self.install
            .as_ref()
            .filter(|install| !install.is_installed())
    }
}

/// Agent identity after converting executable discovery into UI state.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AgentKind {
    Hermes,
    ClaudeCode,
    HerdrClaude,
    HerdrCodex,
    Codex,
    OpenClaw,
    OpenCode,
    Omp,
    /// An agent from the ACP registry that needs no code of its own, by its
    /// registry id.
    Registry(&'static str),
    Custom,
}

impl AgentKind {
    /// Whether the agent runs as its own TUI in a herdr tab.
    pub fn is_herdr(self) -> bool {
        matches!(self, Self::HerdrClaude | Self::HerdrCodex)
    }

    /// Stable id used by `roxd detect-agents` and `roxd service --agent`.
    pub fn id(self) -> &'static str {
        match self {
            Self::Hermes => "hermes",
            Self::ClaudeCode => "claude-code",
            Self::HerdrClaude => "herdr-claude",
            Self::HerdrCodex => "herdr-codex",
            Self::Codex => "codex",
            Self::OpenClaw => "openclaw",
            Self::OpenCode => "opencode",
            Self::Omp => "omp",
            Self::Registry(id) => id,
            Self::Custom => "custom",
        }
    }
}

/// Result of checking one preset against the local machine.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Availability {
    /// Every prerequisite exists and this launch specification can be used.
    Available(DetectedAgent),
    /// Commands that must be installed before the preset can be offered.
    Unavailable { missing: Vec<&'static str> },
}

/// Lookup boundary used by agent presets and replaced with a fake in tests.
pub trait CommandLookup {
    /// Resolve an executable through the environment's command search path.
    fn resolve(&self, command: &str) -> Option<&Path>;
    /// Directory roxd installs npm ACP adapters under, when there is one.
    fn adapter_root(&self) -> Option<&Path>;
    /// The herdr macrod runs inside, if any.
    #[cfg(unix)]
    fn herdr(&self) -> Result<Option<crate::herdr::HerdrSession>, crate::herdr::HcBinMissing>;
}

/// Commands discovered on the process's `PATH`.
pub struct PathCommands {
    found: std::collections::HashMap<&'static str, PathBuf>,
    adapter_root: Option<PathBuf>,
    #[cfg(unix)]
    herdr: Result<Option<crate::herdr::HerdrSession>, crate::herdr::HcBinMissing>,
}

impl PathCommands {
    /// Scan once for every command understood by the built-in presets.
    pub fn discover() -> Self {
        let paths = crate::executable::search_paths();
        let mut found = std::collections::HashMap::new();
        for command in [
            "hermes",
            "hermes-acp",
            "claude",
            "codex",
            "herdr",
            "npm",
            "omp",
            "openclaw",
            "opencode",
        ]
        .into_iter()
        .chain(registry::AGENTS.iter().map(|agent| agent.command))
        {
            if let Some(path) = crate::executable::find(&paths, command) {
                found.insert(command, path);
            }
        }
        let home = environment::Home::new().and_then(|home| home.value().map(PathBuf::from));
        #[cfg(windows)]
        let home = home.or_else(|| {
            environment::Userprofile::new().and_then(|home| home.value().map(PathBuf::from))
        });
        let adapter_root = home.map(|home| home.join(".roxd").join("adapters"));
        Self {
            found,
            adapter_root,
            #[cfg(unix)]
            herdr: crate::herdr::HerdrSession::detect(),
        }
    }
}

impl CommandLookup for PathCommands {
    fn resolve(&self, command: &str) -> Option<&Path> {
        self.found.get(command).map(PathBuf::as_path)
    }

    fn adapter_root(&self) -> Option<&Path> {
        self.adapter_root.as_deref()
    }

    #[cfg(unix)]
    fn herdr(&self) -> Result<Option<crate::herdr::HerdrSession>, crate::herdr::HcBinMissing> {
        self.herdr.clone()
    }
}

/// One known way to expose an installed agent harness over ACP.
pub trait AgentPreset: Sync {
    /// Typed preset identity.
    fn kind(&self) -> AgentKind;
    /// Human-readable name.
    fn name(&self) -> &'static str;
    /// Resolve prerequisites and the corresponding launch specification.
    fn detect(&self, commands: &dyn CommandLookup) -> Availability;
    /// Whether an existing raw harness config represents this preset.
    fn recognizes(&self, harness: &Harness) -> bool;
}

fn direct(
    preset: &dyn AgentPreset,
    commands: &dyn CommandLookup,
    command: &'static str,
    args: impl IntoIterator<Item = &'static str>,
) -> Availability {
    if commands.resolve(command).is_none() {
        return Availability::Unavailable {
            missing: vec![command],
        };
    }
    Availability::Available(DetectedAgent {
        kind: preset.kind(),
        name: preset.name(),
        launch: LaunchSpec::new(command, args),
        note: None,
        install: None,
    })
}

fn is_launch(harness: &Harness, command: &str, args: &[&str]) -> bool {
    harness.command == command
        && harness
            .args
            .iter()
            .map(String::as_str)
            .eq(args.iter().copied())
}

/// Return installed agents in product-preference order.
pub fn discover(commands: &dyn CommandLookup) -> Vec<DetectedAgent> {
    presets()
        .filter_map(|preset| match preset.detect(commands) {
            Availability::Available(agent) => Some(agent),
            Availability::Unavailable { .. } => None,
        })
        .collect()
}

fn preset_for(harness: &Harness) -> Option<&'static dyn AgentPreset> {
    presets().find(|preset| preset.recognizes(harness))
}

/// Friendly name for an existing launch configuration.
pub fn name_for(harness: &Harness) -> Option<&'static str> {
    preset_for(harness).map(|preset| preset.name())
}

/// Preset identity of an existing launch configuration.
pub fn kind_for(harness: &Harness) -> Option<AgentKind> {
    preset_for(harness).map(|preset| preset.kind())
}

/// Re-detect the preset an existing launch configuration came from, when its
/// prerequisites are still installed.
pub fn detected_for(harness: &Harness, commands: &dyn CommandLookup) -> Option<DetectedAgent> {
    preset_for(harness).and_then(|preset| match preset.detect(commands) {
        Availability::Available(agent) => Some(agent),
        Availability::Unavailable { .. } => None,
    })
}

/// The agent an existing launch configuration runs, for showing it: its preset
/// while that is still installed, or the custom command it holds.
pub fn configured(harness: &Harness, commands: &dyn CommandLookup) -> Option<DetectedAgent> {
    if preset_for(harness).is_some() {
        return detected_for(harness, commands);
    }
    Some(DetectedAgent {
        kind: AgentKind::Custom,
        name: CUSTOM_NAME,
        launch: LaunchSpec {
            command: harness.command.clone(),
            args: harness.args.clone(),
            env: harness.env.clone(),
        },
        note: None,
        install: None,
    })
}

/// Parse a custom command line whose program must exist on this machine: a
/// name on `paths`, or an absolute path, since sessions start in the workspace.
pub fn custom_installed(command_line: &str, paths: &[PathBuf]) -> Result<DetectedAgent, String> {
    let agent = custom(command_line)?;
    let command = &agent.launch.command;
    let program = Path::new(command);
    if program.components().count() > 1 {
        if !program.is_absolute() {
            return Err(format!(
                "`{command}` is a relative path; give the agent's full path"
            ));
        }
        if !crate::executable::is_executable(program) {
            return Err(format!("`{command}` is not a program on this computer"));
        }
    } else if crate::executable::find(paths, command).is_none() {
        return Err(format!("`{command}` is not installed on this computer"));
    }
    Ok(agent)
}

/// Double the backslashes that shell splitting would drop, so that a Windows
/// path stays whole. Single quotes keep theirs already.
fn keep_backslashes(command_line: &str) -> String {
    let mut kept = String::with_capacity(command_line.len());
    let mut quote = None;
    for character in command_line.chars() {
        match (character, quote) {
            ('\'' | '"', None) => quote = Some(character),
            (closing, Some(open)) if closing == open => quote = None,
            ('\\', None | Some('"')) => kept.push('\\'),
            _ => {}
        }
        kept.push(character);
    }
    kept
}

/// Parse a custom command line into an ACP launch specification.
pub fn custom(command_line: &str) -> Result<DetectedAgent, String> {
    let command_line = if cfg!(windows) {
        keep_backslashes(command_line)
    } else {
        command_line.to_owned()
    };
    let mut parts = shell_words::split(&command_line)
        .map_err(|error| format!("Could not parse the command: {error}"))?
        .into_iter();
    let command = parts
        .next()
        .filter(|command| !command.is_empty())
        .ok_or_else(|| "Command must not be empty".to_owned())?;
    Ok(DetectedAgent {
        kind: AgentKind::Custom,
        name: CUSTOM_NAME,
        launch: LaunchSpec {
            command,
            args: parts.collect(),
            env: BTreeMap::new(),
        },
        note: None,
        install: None,
    })
}
