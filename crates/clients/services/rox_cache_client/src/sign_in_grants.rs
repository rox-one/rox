//! One-time records of sign-ins in progress: the desktop app's code from the
//! browser, the code that tells another Rox site who is signed in, and the
//! challenge of a passkey sign-in that names no email.
//! Each is taken with GETDEL, so it works once however many callers race.

use crate::RoxCache;

#[cfg(test)]
mod test;

/// How long the desktop app has to redeem its code. The browser hands it over
/// at once on the same computer.
pub const DESKTOP_SIGN_IN_CODE_EXPIRY_SECONDS: u64 = 60;

/// How long another Rox site has to redeem its code. The browser carries it
/// there in one redirect.
pub const SITE_SIGN_IN_CODE_EXPIRY_SECONDS: u64 = 60;

/// How long a person has to answer the passkey prompt.
pub const PASSKEY_SIGN_IN_CHALLENGE_EXPIRY_SECONDS: u64 = 5 * 60;

fn desktop_sign_in_key(code_hash: &str) -> String {
    format!("desktop_sign_in:{code_hash}")
}

fn site_sign_in_key(code_hash: &str) -> String {
    format!("site_sign_in:{code_hash}")
}

fn passkey_sign_in_key(attempt_id: &str) -> String {
    format!("passkey_sign_in:{attempt_id}")
}

impl RoxCache {
    /// Stores what a desktop sign-in code grants. Takes the code's hash, never
    /// the code: errors name the key and callers log them.
    pub async fn set_desktop_sign_in(&self, code_hash: &str, grant: &str) -> anyhow::Result<()> {
        rox_redis::set::set_with_expiry(
            &self.inner,
            &desktop_sign_in_key(code_hash),
            grant,
            DESKTOP_SIGN_IN_CODE_EXPIRY_SECONDS,
        )
        .await
    }

    /// Takes what a desktop sign-in code grants. `None` means the code is
    /// unknown, expired or already taken.
    pub async fn take_desktop_sign_in(&self, code_hash: &str) -> anyhow::Result<Option<String>> {
        rox_redis::get::get_del_optional(&self.inner, &desktop_sign_in_key(code_hash)).await
    }

    /// Stores what another Rox site's sign-in code grants, by the code's hash.
    pub async fn set_site_sign_in(&self, code_hash: &str, grant: &str) -> anyhow::Result<()> {
        rox_redis::set::set_with_expiry(
            &self.inner,
            &site_sign_in_key(code_hash),
            grant,
            SITE_SIGN_IN_CODE_EXPIRY_SECONDS,
        )
        .await
    }

    /// Takes what a site sign-in code grants. `None` means the code is unknown,
    /// expired or already taken.
    pub async fn take_site_sign_in(&self, code_hash: &str) -> anyhow::Result<Option<String>> {
        rox_redis::get::get_del_optional(&self.inner, &site_sign_in_key(code_hash)).await
    }

    /// Stores the challenge issued for a passkey sign-in attempt.
    pub async fn set_passkey_sign_in_challenge(
        &self,
        attempt_id: &str,
        challenge: &str,
    ) -> anyhow::Result<()> {
        rox_redis::set::set_with_expiry(
            &self.inner,
            &passkey_sign_in_key(attempt_id),
            challenge,
            PASSKEY_SIGN_IN_CHALLENGE_EXPIRY_SECONDS,
        )
        .await
    }

    /// Takes the challenge of a passkey sign-in attempt. `None` means it is
    /// unknown, expired or already answered.
    pub async fn take_passkey_sign_in_challenge(
        &self,
        attempt_id: &str,
    ) -> anyhow::Result<Option<String>> {
        rox_redis::get::get_del_optional(&self.inner, &passkey_sign_in_key(attempt_id)).await
    }
}
