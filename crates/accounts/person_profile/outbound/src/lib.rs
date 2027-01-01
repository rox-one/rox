#![deny(missing_docs)]
//! Part of `person_profile`: the outbound adapters behind the core's ports: storage, queues and external clients.

#[cfg(feature = "postgres")]
pub mod pg_person_profile_repo;
