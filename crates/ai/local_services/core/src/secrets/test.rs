use super::*;

fn wanted() -> Secrets {
    serde_json::from_str(
        r#"{ "values": { "ROXD_A": "hex", "ROXD_PAIR": "rsa-pair" }, "identities": ["email-service"] }"#,
    )
    .unwrap()
}

#[test]
fn everything_is_missing_at_first_and_nothing_afterwards() {
    let secrets = wanted();
    let first = secrets.missing(&BTreeSet::new());
    assert_eq!(first.values, secrets.values);
    assert_eq!(first.identities, secrets.identities);
    assert_eq!(
        secrets.variables().into_iter().collect::<Vec<_>>(),
        [
            "ROXD_A",
            "ROXD_PAIR_PRIVATE",
            "ROXD_PAIR_PUBLIC",
            "ROXD_RPC_AUTHORITY",
            "ROXD_RPC_EMAIL_SERVICE_CERTIFICATE",
            "ROXD_RPC_EMAIL_SERVICE_KEY",
        ]
    );
    assert!(secrets.missing(&secrets.variables()).is_empty());
}

#[test]
fn a_new_service_gets_a_certificate_together_with_all_others_and_no_value_changes() {
    let existing = wanted().variables();
    let mut newer = wanted();
    newer.identities.insert("calendar-service".to_owned());
    let missing = newer.missing(&existing);
    assert!(missing.values.is_empty());
    assert_eq!(missing.identities, newer.identities);
}
