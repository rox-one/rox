#![deny(missing_docs)]
//! A person's private living profile: what the app knows about them, where it
//! comes from, what it expects them to do and how often that comes true.
//!
//! Domain layer: models, ports, and the service implementation.

pub mod models;

pub mod ports;

mod progress;

pub mod reading;

pub mod service;
