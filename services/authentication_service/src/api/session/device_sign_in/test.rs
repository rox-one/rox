use super::*;
use axum::http::HeaderValue;

#[test]
fn a_match_code_is_four_digits() {
    for _ in 0..200 {
        let code = match_code();
        assert_eq!(code.len(), 4);
        assert!(code.bytes().all(|byte| byte.is_ascii_digit()));
    }
}

#[test]
fn a_long_user_agent_is_cut_and_an_empty_one_dropped() {
    let mut headers = HeaderMap::new();
    assert_eq!(user_agent(&headers), None);
    headers.insert(USER_AGENT, HeaderValue::from_static("  "));
    assert_eq!(user_agent(&headers), None);
    let long = HeaderValue::from_str(&"a".repeat(USER_AGENT_LIMIT * 2)).unwrap();
    headers.insert(USER_AGENT, long);
    assert_eq!(user_agent(&headers).unwrap().len(), USER_AGENT_LIMIT);
}

#[test]
fn the_new_device_learns_only_the_status() {
    let state = DeviceSignInState {
        status: DeviceSignInStatus::SignedIn,
    };
    let body = serde_json::to_value(state).unwrap();
    assert_eq!(body, serde_json::json!({ "status": "signed_in" }));
}
