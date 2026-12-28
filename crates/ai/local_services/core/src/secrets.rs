//! The secrets an installation makes for itself.
//!
//! A set of services is the same for everyone, so it holds no secret: its
//! Compose file names variables, and the manifest says what kind of value each
//! one needs. The values are made on the computer at the first installation and
//! never change afterwards, because the data on the disk was written with them.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

#[cfg(test)]
mod test;

/// What a secret looks like.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum SecretKind {
    /// 32 random bytes as hexadecimal digits.
    Hex,
    /// 32 random bytes as Base64.
    Base64,
    /// An RSA key pair, `…_PRIVATE` as PKCS#8 and `…_PUBLIC`.
    RsaPair,
    /// An RSA private key as PKCS#1.
    RsaPkcs1,
    /// An Ed25519 host key in OpenSSH's own format.
    SshHost,
}

impl SecretKind {
    /// The variables a secret called `name` is read from.
    #[must_use]
    pub fn variables(self, name: &str) -> Vec<String> {
        match self {
            Self::RsaPair => vec![private_variable(name), public_variable(name)],
            Self::Hex | Self::Base64 | Self::RsaPkcs1 | Self::SshHost => vec![name.to_owned()],
        }
    }
}

/// The variable with the private half of the pair `name`.
#[must_use]
pub fn private_variable(name: &str) -> String {
    format!("{name}_PRIVATE")
}

/// The variable with the public half of the pair `name`.
#[must_use]
pub fn public_variable(name: &str) -> String {
    format!("{name}_PUBLIC")
}

/// The variable with the certificate of the authority all services trust.
pub const AUTHORITY_VARIABLE: &str = "ROXD_RPC_AUTHORITY";

fn identity_variable(identity: &str, part: &str) -> String {
    let name = identity.replace('-', "_").to_uppercase();
    format!("ROXD_RPC_{name}_{part}")
}

/// The variable with the certificate `identity` shows to other services.
#[must_use]
pub fn certificate_variable(identity: &str) -> String {
    identity_variable(identity, "CERTIFICATE")
}

/// The variable with the key of that certificate.
#[must_use]
pub fn certificate_key_variable(identity: &str) -> String {
    identity_variable(identity, "KEY")
}

/// The secrets a set of services needs.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Secrets {
    /// Every value by its name.
    #[serde(default)]
    pub values: BTreeMap<String, SecretKind>,
    /// Services that prove who they are to each other, by the name in their
    /// certificate.
    #[serde(default)]
    pub identities: BTreeSet<String>,
}

/// What an installation has to make.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Missing {
    /// Values that do not exist yet.
    pub values: BTreeMap<String, SecretKind>,
    /// Whose certificates to issue: everyone's or nobody's. The authority's own
    /// key is not kept, so a later certificate would not match the others.
    pub identities: BTreeSet<String>,
}

impl Missing {
    /// Whether everything exists.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.values.is_empty() && self.identities.is_empty()
    }
}

impl Secrets {
    /// Whether the set needs any.
    #[must_use]
    pub fn is_empty(&self) -> bool {
        self.values.is_empty() && self.identities.is_empty()
    }

    /// Every variable the set reads a secret from.
    #[must_use]
    pub fn variables(&self) -> BTreeSet<String> {
        let values = self
            .values
            .iter()
            .flat_map(|(name, kind)| kind.variables(name));
        values.chain(self.identity_variables()).collect()
    }

    fn identity_variables(&self) -> impl Iterator<Item = String> {
        let authority = (!self.identities.is_empty()).then(|| AUTHORITY_VARIABLE.to_owned());
        let own = self
            .identities
            .iter()
            .flat_map(|name| [certificate_variable(name), certificate_key_variable(name)]);
        own.chain(authority)
    }

    /// What is still to be made when the variables in `existing` have values.
    #[must_use]
    pub fn missing(&self, existing: &BTreeSet<String>) -> Missing {
        let absent = |name: &String| !existing.contains(name);
        let values = self
            .values
            .iter()
            .filter(|(name, kind)| kind.variables(name).iter().any(absent))
            .map(|(name, kind)| (name.clone(), *kind))
            .collect();
        let identities = if self.identity_variables().any(|name| absent(&name)) {
            self.identities.clone()
        } else {
            BTreeSet::new()
        };
        Missing { values, identities }
    }
}
