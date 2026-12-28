//! Agents from the public ACP registry that speak ACP themselves, so all they
//! need is the right arguments.
//!
//! Ids and arguments follow
//! <https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json>.
//! roxd offers an agent only when its command is already installed; it
//! downloads none of them. An agent is left out when finding its command would
//! not mean finding the agent: a common word other programs use (`bob`, `nova`,
//! `pool`, `muse`, `cortex`, `antigravity`, `duo`), or a name the registry does
//! not state (its `uvx` packages). Those still run as a custom command.

use std::collections::BTreeMap;

use super::{
    AgentKind, AgentPreset, Availability, CommandLookup, DetectedAgent, LaunchSpec, is_launch,
};
use crate::config::Harness;

/// One registry agent.
pub(super) struct RegistryAgent {
    /// Registry id.
    id: &'static str,
    name: &'static str,
    /// Command the agent's own installer puts on `PATH`.
    pub(super) command: &'static str,
    /// Arguments that make it serve ACP over stdio.
    args: &'static [&'static str],
    env: &'static [(&'static str, &'static str)],
}

const fn agent(
    id: &'static str,
    name: &'static str,
    command: &'static str,
    args: &'static [&'static str],
) -> RegistryAgent {
    RegistryAgent {
        id,
        name,
        command,
        args,
        env: &[],
    }
}

/// Offered in this order, after the presets that have code of their own.
pub(super) static AGENTS: &[RegistryAgent] = &[
    agent("cursor", "Cursor", "cursor-agent", &["acp"]),
    agent("gemini", "Gemini CLI", "gemini", &["--acp"]),
    agent(
        "github-copilot-cli",
        "GitHub Copilot",
        "copilot",
        &["--acp"],
    ),
    agent("qwen-code", "Qwen Code", "qwen", &["--acp"]),
    agent("kimi-code", "Kimi Code", "kimi", &["acp"]),
    agent("cline", "Cline", "cline", &["--acp"]),
    agent("kilo", "Kilo", "kilo", &["acp"]),
    agent("kiro", "Kiro CLI", "kiro-cli", &["acp"]),
    RegistryAgent {
        id: "auggie",
        name: "Auggie CLI",
        command: "auggie",
        args: &["--acp"],
        env: &[("AUGMENT_DISABLE_AUTO_UPDATE", "1")],
    },
    RegistryAgent {
        id: "factory-droid",
        name: "Factory Droid",
        command: "droid",
        args: &["exec", "--output-format", "acp-daemon"],
        // It runs inside a session; an update must not replace it there.
        env: &[
            ("DROID_DISABLE_AUTO_UPDATE", "true"),
            ("FACTORY_DROID_AUTO_UPDATE_ENABLED", "false"),
        ],
    },
    agent("mistral-vibe", "Mistral Vibe", "vibe-acp", &[]),
    agent("amp-acp", "Amp", "amp-acp", &[]),
    agent("devin", "Devin", "devin", &["acp"]),
    agent("junie", "Junie", "junie", &["--acp=true"]),
    agent("grok-build", "Grok Build", "grok", &["agent", "stdio"]),
    agent("qoder", "Qoder CLI", "qodercli", &["--acp"]),
    agent("codebuddy-code", "Codebuddy Code", "codebuddy", &["--acp"]),
    agent("pi-acp", "pi", "pi-acp", &[]),
    agent("deepagents", "DeepAgents", "deepagents-acp", &[]),
    agent("glm-acp-agent", "GLM Agent", "glm-acp-agent", &[]),
    agent("dimcode", "DimCode", "dimcode", &["acp"]),
    agent("dirac", "Dirac", "dirac", &["--acp"]),
    agent("stakpak", "Stakpak", "stakpak", &["acp"]),
    RegistryAgent {
        id: "vtcode",
        name: "VT Code",
        command: "vtcode",
        args: &["acp"],
        env: &[("VT_ACP_ENABLED", "1"), ("VT_ACP_ZED_ENABLED", "1")],
    },
    agent("crow-cli", "crow-cli", "crow-cli", &["acp"]),
    agent("autohand", "Autohand Code", "autohand", &["--acp"]),
    agent("corust-agent", "Corust Agent", "corust-agent-acp", &[]),
    agent("harn", "Harn", "harn", &["serve", "acp"]),
    agent("kimchi", "Kimchi", "kimchi", &["--mode", "acp"]),
    agent("sigit", "siGit Code", "sigit", &[]),
    // Last: a database migration tool is called `goose` too.
    agent("goose", "goose", "goose", &["acp"]),
];

impl AgentPreset for RegistryAgent {
    fn kind(&self) -> AgentKind {
        AgentKind::Registry(self.id)
    }

    fn name(&self) -> &'static str {
        self.name
    }

    fn detect(&self, commands: &dyn CommandLookup) -> Availability {
        if commands.resolve(self.command).is_none() {
            return Availability::Unavailable {
                missing: vec![self.command],
            };
        }
        let env: BTreeMap<String, String> = self
            .env
            .iter()
            .map(|(name, value)| ((*name).to_owned(), (*value).to_owned()))
            .collect();
        Availability::Available(DetectedAgent {
            kind: self.kind(),
            name: self.name,
            launch: LaunchSpec {
                env,
                ..LaunchSpec::new(self.command, self.args.iter().copied())
            },
            note: None,
            install: None,
        })
    }

    fn recognizes(&self, harness: &Harness) -> bool {
        is_launch(harness, self.command, self.args)
    }
}
