//! Ties a provider sign-in to the browser that started it.
//!
//! `/login/sso` leaves a random value in a cookie and sends its hash through
//! the provider in the state. `/oauth/redirect` compares the two.

use super::SsoState;
use crate::api::utils::{create_sso_browser_cookie, generate_session_code, sso_browser_cookie};
use sha2::{Digest, Sha256};
use tower_cookies::Cookies;

#[cfg(test)]
mod test;

/// Marks this browser, once for all of its sign-ins, and returns the hash its
/// sign-in carries. Two tabs signing in at a time share the mark.
pub(super) fn mark(cookies: &Cookies) -> String {
    let value = sso_browser_cookie(cookies).unwrap_or_else(generate_session_code);
    cookies.add(create_sso_browser_cookie(&value));
    hash(&value)
}

/// Whether the sign-in that carries `state` was started by this browser.
pub(in crate::api) fn started_here(cookies: &Cookies, state: Option<&SsoState>) -> bool {
    state
        .and_then(|state| state.browser.as_deref())
        .zip(sso_browser_cookie(cookies))
        .is_some_and(|(started_by, value)| started_by == hash(&value))
}

fn hash(value: &str) -> String {
    format!("{:x}", Sha256::digest(value.as_bytes()))
}
