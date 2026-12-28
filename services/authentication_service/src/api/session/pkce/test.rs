use super::*;

/// The verifier and challenge of RFC 7636, Appendix B.
const VERIFIER: &str = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";
const CHALLENGE: &str = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

#[test]
fn a_challenge_is_a_sha256_in_base64url() {
    assert!(answers(VERIFIER, CHALLENGE));
    for malformed in ["", "short", &CHALLENGE[1..], &format!("{CHALLENGE}=")] {
        assert!(CodeChallenge::parse(malformed).is_none(), "{malformed}");
        assert!(!answers(VERIFIER, malformed), "{malformed}");
    }
}

#[test]
fn a_verifier_is_43_to_128_unreserved_characters() {
    assert!(CodeChallenge::answered_by(&"a".repeat(43)).is_some());
    assert!(CodeChallenge::answered_by(&"a".repeat(128)).is_some());
    for malformed in ["a".repeat(42), "a".repeat(129), " ".repeat(43)] {
        assert!(CodeChallenge::answered_by(&malformed).is_none());
    }
}

#[test]
fn another_secret_does_not_answer() {
    assert!(!answers(&"a".repeat(43), CHALLENGE));
}
