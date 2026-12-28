use super::*;

#[test]
fn a_matching_code_is_accepted() {
    assert_eq!(
        refuse_unless_matched(PasswordlessCodeCheck::Matches),
        Ok(())
    );
}

/// A sign-in-only request emails a code only to an address with an account,
/// so a different answer for "no code" would say the address has none.
#[test]
fn a_missing_code_and_a_wrong_one_get_the_same_answer() {
    let missing = refuse_unless_matched(PasswordlessCodeCheck::NoCode);
    assert_eq!(missing, Err((StatusCode::UNAUTHORIZED, "invalid code")));
    assert_eq!(missing, refuse_unless_matched(PasswordlessCodeCheck::Wrong));
}

/// Whoever asked for the code chose this address, and whoever opens the link
/// is signed in on the way there.
#[test]
fn only_the_apps_own_pages_follow_a_sign_in() {
    for own in [
        "https://app.rox.one/app",
        "rox:///login",
        "macro://login",
        "tauri://localhost/app",
    ] {
        assert_eq!(return_page(own).as_str(), own);
    }
    for foreign in [
        "https://example.com/app",
        "https://app.rox.one.example.com/app",
        "//example.com/app",
        "javascript:alert(1)",
        "not a url",
        "",
    ] {
        assert_eq!(return_page(foreign), default_redirect_url(), "{foreign}");
    }
}
