#![deny(missing_docs)]
//! Team credential vault: policy in domain, metadata in Postgres, values in OpenBao.
//!
//! Provider-independent vault model and authorization service.

pub mod agent;
pub mod models;
pub mod ports;
pub mod service;
pub mod trace_context;

/// Shared test adapters use the same async trait expansion as the vault ports.
#[cfg(any(test, feature = "test-utils"))]
pub use async_trait::async_trait;

#[cfg(test)]
extern crate self as passwords_core;

#[cfg(test)]
#[path = "../../tests/support/mod.rs"]
mod test_support;
