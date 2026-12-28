use serde::Deserialize;

use super::*;

/// What `packages/lexical-core/tests/bot-proposal-text.test.ts` reads too, with
/// the parser the chat has.
const CASES: &str = include_str!("fixtures/inert.json");

#[derive(Deserialize)]
struct Case {
    name: String,
    text: String,
    inert: String,
}

#[test]
fn each_text_is_made_inert() {
    let cases: Vec<Case> = serde_json::from_str(CASES).unwrap();
    assert!(!cases.is_empty());
    for case in cases {
        assert_eq!(inert(&case.text), case.inert, "{}", case.name);
    }
}

/// The database can't hold it.
#[test]
fn no_text_keeps_u0000() {
    assert_eq!(inert("a\0b https:\0//x"), "ab https\\:/\\/x");
}

#[test]
fn a_mention_that_never_ends_is_text() {
    assert_eq!(inert("<m-video>{} и всё"), "‹m-video>{} и всё");
}
