//! What the one-time codes of this directory share: proof of the secret that
//! started a sign-in (PKCE, RFC 7636), and the hash a code is stored under.

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use sha2::{Digest, Sha256};

#[cfg(test)]
mod test;

/// RFC 7636 §4.1: a verifier is 43 to 128 unreserved characters.
const VERIFIER_LENGTH: std::ops::RangeInclusive<usize> = 43..=128;

/// SHA-256 of a secret, as PKCE's `S256` method sends it.
#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) struct CodeChallenge([u8; 32]);

impl CodeChallenge {
    pub(super) fn parse(raw: &str) -> Option<Self> {
        let bytes = URL_SAFE_NO_PAD.decode(raw).ok()?;
        bytes.try_into().ok().map(Self)
    }

    /// The challenge a verifier answers, or `None` when it is not a verifier.
    fn answered_by(verifier: &str) -> Option<Self> {
        let well_formed = VERIFIER_LENGTH.contains(&verifier.len())
            && verifier
                .bytes()
                .all(|byte| byte.is_ascii_alphanumeric() || b"-._~".contains(&byte));
        well_formed.then(|| Self(Sha256::digest(verifier).into()))
    }
}

/// Whether `verifier` is the secret behind `challenge`.
pub(super) fn answers(verifier: &str, challenge: &str) -> bool {
    CodeChallenge::answered_by(verifier)
        .is_some_and(|answered| CodeChallenge::parse(challenge) == Some(answered))
}

/// The cache holds a code's hash, so reading the cache yields no usable code.
pub(super) fn code_hash(code: &str) -> String {
    URL_SAFE_NO_PAD.encode(Sha256::digest(code))
}
