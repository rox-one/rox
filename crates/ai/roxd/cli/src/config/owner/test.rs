use super::*;

const TEMPLATE: &str = include_str!("../../../../default.macrod.toml");

/// What the other program wrote until 5 November 2026.
const OTHER_WITH_IDENTITY: &str = r#"
[macro]
api_url = "https://gateway.macro.com/agent-harness"
storage_url = "https://gateway.macro.com/dss"
web_url = "https://macro.com/app"

[identity]
scope = "personal"
allow_permission_bypass = true

[workspace]
path = "/work"

[credentials]
harness_id = "00000000-0000-0000-0000-0000004a125a"
token = "mhns_other"
scope = "personal"
"#;

/// What the other program writes since: its addresses only in comments.
const OTHER_CURRENT: &str = r#"
# Development overrides; every key defaults to production.
# [macro]
# api_url = "https://gateway.macro.com/agent-harness"
# storage_url = "https://gateway.macro.com/dss"
# web_url = "https://macro.com/app"

[workspace]
path = "/work"

[credentials]
harness_id = "00000000-0000-0000-0000-0000004a125a"
token = "mhns_other"
"#;

const NO_ADDRESS: &str = r#"
[workspace]
path = "/work"

[credentials]
harness_id = "00000000-0000-0000-0000-0000004a125a"
token = "mhns_unknown"
"#;

const SHARED: &str = "/home/someone/.macrod/macrod.toml";
const SHARED_PROFILE: &str = "/home/someone/.macrod/profiles/work.toml";
const ELSEWHERE: &str = "/srv/rox/macrod.toml";

fn reason(path: &str, raw: &str, proof: Proof) -> Option<ForeignReason> {
    let table = toml::from_str(raw).expect("valid TOML");
    check(Path::new(path), raw, &table, proof)
        .err()
        .map(|foreign| foreign.reason)
}

#[test]
fn a_file_with_the_other_servers_is_refused_wherever_it_lies() {
    for path in [SHARED, SHARED_PROFILE, ELSEWHERE] {
        assert_eq!(
            reason(path, OTHER_WITH_IDENTITY, Proof::WhereShared),
            Some(ForeignReason::OtherServers),
            "{path}"
        );
    }
}

#[test]
fn one_foreign_address_among_rox_ones_is_enough() {
    let mixed = "[macro]\napi_url = \"https://app.rox.one/agent-harness\"\n\
                 storage_url = \"https://Gateway.Macro.com/dss\"\n";
    assert_eq!(
        reason(SHARED, mixed, Proof::WhereShared),
        Some(ForeignReason::OtherServers)
    );
}

#[test]
fn a_shared_file_that_does_not_show_its_owner_is_refused() {
    for path in [SHARED, SHARED_PROFILE] {
        for raw in [OTHER_CURRENT, NO_ADDRESS] {
            assert_eq!(
                reason(path, raw, Proof::WhereShared),
                Some(ForeignReason::Unproven),
                "{path}"
            );
        }
    }
}

#[test]
fn a_file_somebody_named_outside_the_shared_folder_needs_no_proof() {
    assert_eq!(reason(ELSEWHERE, NO_ADDRESS, Proof::WhereShared), None);
    assert_eq!(
        reason(ELSEWHERE, NO_ADDRESS, Proof::Always),
        Some(ForeignReason::Unproven)
    );
}

#[test]
fn files_rox_created_are_its_own() {
    let earlier_template = TEMPLATE.replace("app.rox.one", "gateway.rox.one");
    let development = "[macro]\napi_url = \"http://localhost:50009/agent-harness\"\n\
                       storage_url = \"http://localhost:50009/dss\"\n";
    for raw in [TEMPLATE, &earlier_template, development] {
        for path in [SHARED, SHARED_PROFILE, ELSEWHERE] {
            assert_eq!(reason(path, raw, Proof::Always), None, "{path}\n{raw}");
        }
    }
}

#[test]
fn look_alike_hosts_are_neither_owner() {
    assert!(!names_rox("https://rox.one.example.com/"));
    assert!(!names_rox("https://notrox.one/"));
    assert!(!names_other_servers("https://notmacro.com/app"));
    assert!(names_other_servers("wss://gateway.macro.com:443/x"));
    assert!(names_rox("# https://app.rox.one"));
}

#[test]
fn the_message_names_the_file_and_a_way_on() {
    let table = toml::from_str(OTHER_WITH_IDENTITY).expect("valid TOML");
    let message = check(
        Path::new(SHARED),
        OTHER_WITH_IDENTITY,
        &table,
        Proof::WhereShared,
    )
    .expect_err("foreign")
    .to_string();
    assert!(message.contains(SHARED));
    assert!(message.contains("roxd --profile rox"));
    assert!(!message.contains("mhns_"));
}
