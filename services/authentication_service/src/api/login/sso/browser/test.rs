use super::*;
use cookie::{Cookie, SameSite};
use rox_auth::constant::SessionCookieScope;
use rox_env::Environment;

fn started_by(browser: String) -> SsoState {
    SsoState {
        browser: Some(browser),
        ..SsoState::default()
    }
}

/// The value of the mark, as the browser would send it back.
fn mark_in(cookies: &Cookies) -> Cookie<'static> {
    cookies.list().pop().expect("a mark").into_owned()
}

#[test]
fn a_browser_finishes_the_sign_in_it_started() {
    let cookies = Cookies::default();
    let state = started_by(mark(&cookies));
    assert!(started_here(&cookies, Some(&state)));
}

#[test]
fn two_tabs_finish_their_sign_ins_in_any_order() {
    let cookies = Cookies::default();
    let first = started_by(mark(&cookies));
    let second = started_by(mark(&cookies));
    assert!(started_here(&cookies, Some(&second)));
    assert!(started_here(&cookies, Some(&first)));
}

#[test]
fn another_browser_does_not_finish_it() {
    let state = started_by(mark(&Cookies::default()));

    let unmarked = Cookies::default();
    assert!(!started_here(&unmarked, Some(&state)));

    let other = Cookies::default();
    mark(&other);
    assert!(!started_here(&other, Some(&state)));
}

#[test]
fn a_return_that_names_no_browser_is_not_ours() {
    let cookies = Cookies::default();
    mark(&cookies);
    assert!(!started_here(&cookies, None));
    assert!(!started_here(&cookies, Some(&SsoState::default())));
}

#[test]
fn the_state_does_not_carry_the_value_of_the_cookie() {
    let cookies = Cookies::default();
    let sent = mark(&cookies);
    assert_ne!(mark_in(&cookies).value(), sent);
}

#[test]
fn an_empty_mark_is_replaced() {
    let cookies = Cookies::default();
    let name = create_sso_browser_cookie("").name().to_owned();
    cookies.add(Cookie::new(name, ""));
    let state = started_by(mark(&cookies));
    assert!(!mark_in(&cookies).value().is_empty());
    assert!(started_here(&cookies, Some(&state)));
}

#[test]
fn the_mark_returns_from_the_providers_page_and_only_to_the_server() {
    use crate::api::utils::create_sso_browser_cookie_for;
    for (scope, name, domain) in [
        (SessionCookieScope::HostOnly, "__Host-rox-sso-browser", None),
        (
            SessionCookieScope::Domain,
            "rox-sso-browser",
            Some("rox.one"),
        ),
    ] {
        let cookie = create_sso_browser_cookie_for("value", Environment::Production, scope);
        assert_eq!(cookie.name(), name);
        assert_eq!(cookie.domain(), domain);
        // Strict would hold it back on the way from the provider.
        assert_eq!(cookie.same_site(), Some(SameSite::Lax));
        assert_eq!(cookie.secure(), Some(true));
        assert_eq!(cookie.http_only(), Some(true));
        assert_eq!(cookie.path(), Some("/"));
    }
}
