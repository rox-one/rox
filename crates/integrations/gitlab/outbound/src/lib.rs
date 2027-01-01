#![deny(missing_docs)]
//! Part of `gitlab`: GitLab's API, the connections table and the token cipher
//! behind the core's ports.

mod api;
mod kms;
mod pg;

pub use api::HttpGitlabApi;
pub use kms::KmsGitlabTokenCipher;
pub use pg::PgGitlabConnections;
