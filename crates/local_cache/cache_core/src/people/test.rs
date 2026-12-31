#[test]
fn checked_in_transport_schema_matches_rust() {
    assert_eq!(
        super::schema::schemas(),
        serde_json::from_str::<serde_json::Value>(include_str!("schema.json")).unwrap(),
        "regenerate with bun run gen-cache-people-schema --rust in apps/web"
    );
}

#[test]
fn ranking_facts_sent_by_the_web_app_are_accepted() {
    let facts: super::PersonFacts = serde_json::from_value(serde_json::json!({
        "lastInteractionMs": 10,
        "secondaryInbox": false,
        "macroFrecencyMs": 20,
        "emailFrecencyMs": 30,
    }))
    .unwrap();
    assert_eq!(facts.rox_frecency_ms, Some(20));
    assert_eq!(facts.email_frecency_ms, Some(30));
}
