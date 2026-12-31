#![deny(missing_docs)]
//! Rox extensions: profile state, the install lifecycle, the permission broker,
//! consent and audit, over Postgres, with the agent tool surface and the
//! management HTTP API as inbound adapters.
//!
//! Ownership of definitions (R2 reconciliation):
//! - `domain::{models, ports, lifecycle, service}` own lifecycle ids, models and
//!   ports, and the one closed `ErrorCode` list.
//! - `domain::authority` owns the authority ports, the capability vocabulary and
//!   the host decision function `Broker::decide`. Its ids re-export the lifecycle
//!   ids.
//! - `domain::agent_tools` owns the shared agent management and decision ports.
//!   The HTTP client and the local service both implement these contracts.

mod agent_link_protocol;

/// Composition root connecting lifecycle, authority, HTTP, agent tools and Postgres.
pub mod compose;

/// Provider-independent model, ports and services.
pub mod domain {
    pub mod agent_tools;
    pub mod authority;
    pub mod bot_template;
    pub mod contribution_toggles;
    pub mod curator_queue;
    pub mod dependencies;
    pub mod drafts;
    pub mod host_calls;
    pub mod journal;
    pub mod lifecycle;
    pub mod models;
    pub mod packs;
    pub mod personal_action;
    pub mod personal_action_lifecycle;
    pub mod ports;
    pub mod safe_mode;
    pub mod secrets;
    pub mod service;
    pub mod slot_holders;
    pub mod theme;
}

/// Adapters called by other crates: agent tools and the HTTP API.
pub mod inbound {
    pub mod agent_link;
    pub mod agent_tools;
    pub mod http;
    /// Per-turn personal action interpreter; no package installation or effects.
    pub mod personal_action_tools;
}

/// Adapters to Postgres and other crates.
pub mod outbound {
    pub mod agent_link;
    pub mod authority_pg;
    pub mod caller_rights_pg;
    pub mod curator_queue_pg;
    pub mod http_tls;
    pub mod postgres;
}
