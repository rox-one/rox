use super::*;

#[test]
fn every_service_with_routes_has_an_address_in_both_domains() {
    let file = caddyfile();
    let hosts = hosts();
    for service in ServiceId::all().filter(|service| !service.service().routes.is_empty()) {
        assert!(hosts.contains(&format!("{service}.rox.local")));
        assert!(file.contains(&format!("https://{service}.rox.local {{")));
        assert!(file.contains(&format!("http://{service}.rox.localhost {{")));
    }
    assert_eq!(host(ServiceId::Database), None);
    assert!(!file.contains("database.rox"));
}

#[test]
fn hosts_lines_name_only_this_computer() {
    for line in hosts_lines().lines() {
        let (address, name) = line.split_once(' ').unwrap();
        assert!(["127.0.0.1", "::1"].contains(&address));
        assert!(name == DOMAIN || name.ends_with(".rox.local"));
    }
}

#[test]
fn a_longer_path_is_never_taken_by_a_shorter_one() {
    // `/mcp` must not answer `/mcp-anything`.
    let file = caddyfile();
    assert!(file.contains("path /mcp /mcp/*\n"));
    assert!(!file.contains("path /mcp*"));
}

#[test]
fn the_services_ask_the_gateways_own_container_for_features() {
    let file = caddyfile();
    assert_eq!(FLAGS_ORIGIN, format!("http://{CONTAINER}"));
    assert!(file.contains(&format!("{FLAGS_ORIGIN} {{\n\thandle /api/flags {{")));
    assert!(FLAGS_MOUNT.ends_with("/api/flags"));
}

#[test]
fn a_missing_part_of_the_app_is_not_answered_with_its_page() {
    let file = caddyfile();
    let app = file.split("handle_path /app/*").nth(1).unwrap();
    let (parts, pages) = app.split_once("\t\thandle {").unwrap();
    assert!(parts.contains("*.js") && parts.contains("file_server"));
    assert!(!parts.contains("index.html"));
    assert!(pages.contains("try_files {path} /index.html"));
}

#[test]
fn braces_match() {
    let file = caddyfile();
    assert_eq!(file.matches('{').count(), file.matches('}').count());
}

#[test]
fn only_the_installations_own_page_gets_a_known_origin() {
    let file = caddyfile();
    let rewrites = file.matches("header_up Origin").count();
    let guarded = file.matches("reverse_proxy @own_page").count();
    assert_eq!(rewrites, guarded);
    assert!(guarded > 0);
}

#[test]
fn another_page_cannot_reach_the_sign_in_codes() {
    let file = caddyfile();
    let refusals = file.matches("respond @other_page 403").count();
    let upstreams = file.matches("reverse_proxy mailpit:8025").count();
    assert_eq!(refusals, upstreams);
    assert!(refusals > 0);
}
