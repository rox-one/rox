use super::*;
use crate::local::identity;

const ORIGIN: &str = "http://rox.localhost:8080";

fn values() -> Values {
    Values::new(
        vec!["https://localhost:25009".to_owned()],
        ORIGIN.to_owned(),
    )
}

fn of(container: &str, name: &str, value: &str) -> Option<String> {
    values().of(container, name, value).unwrap()
}

#[test]
fn a_published_key_becomes_a_secret_of_the_installation() {
    let services = of(
        "document_storage_service",
        "INTERNAL_API_SECRET_KEY",
        "local",
    );
    let accounts = of(
        "authentication-service",
        "SERVICE_INTERNAL_AUTH_KEY",
        "local",
    );

    assert_eq!(services.as_deref(), Some("${ROXD_INTERNAL_KEY:?}"));
    assert_eq!(accounts, services);
}

#[test]
fn a_pair_gives_each_variable_its_half() {
    let private = of(
        "authentication-service",
        "ROX_API_TOKEN_PRIVATE_SECRET_KEY",
        "x",
    )
    .unwrap();
    let public = of("authentication-service", "ROX_API_TOKEN_PUBLIC_KEY", "x").unwrap();

    assert_ne!(private, public);
    let made = SecretKind::RsaPair.variables("ROXD_API_TOKEN");
    assert_eq!(
        vec![private, public],
        made.iter().map(|name| required(name)).collect::<Vec<_>>()
    );
}

#[test]
fn an_unknown_secret_stops_the_build() {
    let error = values()
        .of("document_storage_service", "NEW_PARTNER_API_KEY", "abc")
        .unwrap_err();

    assert!(error.to_string().contains("NEW_PARTNER_API_KEY"), "{error}");
}

#[test]
fn a_connection_is_off_until_the_person_adds_a_key() {
    assert_eq!(
        of("document_storage_service", "GROQ_API_KEY", "x").as_deref(),
        Some("${ROXD_OWN_GROQ_API_KEY:-not-set}")
    );
    // Empty means off to its reader, so it stays empty.
    assert_eq!(
        of("agent_harness_service", "DAYTONA_API_KEY", "").as_deref(),
        Some("${ROXD_OWN_DAYTONA_API_KEY:-}")
    );
}

#[test]
fn the_account_service_keeps_its_sign_that_there_is_no_stripe() {
    let stubs = include_str!("../../local_env.rs");
    let service = include_str!(
        "../../../../../../../../services/authentication_service/src/service/user/create_user.rs"
    );
    let marker = "local-stripe-secret";

    assert!(stubs.contains(marker) && service.contains(marker));
    let kept = of("authentication-service", "STRIPE_SECRET_KEY", marker);
    assert_eq!(kept.as_deref(), Some(marker));
}

#[test]
fn features_and_usage_never_ask_an_address_outside() {
    for name in [
        "OVERRIDE_FLAG_PIG_URL",
        "OVERRIDE_POSTHOG_URL",
        "POSTHOG_HOST",
    ] {
        let value = of("document_storage_service", name, "https://us.i.posthog.com");
        assert_eq!(value.as_deref(), Some(FLAGS_ORIGIN), "{name}");
    }
    for name in ADDED {
        let value = of("document_storage_service", name, NOT_SET);
        assert!(value.is_some(), "{name} is added and then left out");
    }
}

#[test]
fn addresses_and_the_database_password_are_the_installations_own() {
    assert_eq!(
        of(
            "authentication-service",
            "FRONTEND_ORIGIN",
            "https://localhost:25009/app"
        )
        .as_deref(),
        Some("http://rox.localhost:8080/app")
    );
    assert_eq!(
        of(
            "document_storage_service",
            "DATABASE_URL",
            "postgres://user:password@db/rox"
        )
        .as_deref(),
        Some("postgres://user:${ROXD_DATABASE_PASSWORD:?}@db/rox")
    );
}

#[test]
fn what_only_a_developer_has_is_left_out() {
    for name in DROPPED {
        assert_eq!(of("agent_harness_service", name, "x"), None, "{name}");
    }
}

fn setup() -> serde_json::Value {
    serde_json::json!({
        "variables": { "price": "$5" },
        "apiKeys": [{ "key": identity::FUSIONAUTH_API_KEY }],
        "requests": [
            {
                "url": "/api/key/import/test-key-id",
                "body": { "key": { "secret": "generated-per-stack-jwt-secret" } }
            },
            { "body": { "client": identity::CLIENT_SECRET } },
            { "body": { "password": crate::local::kickstart::ADMIN_PASSWORD } },
            { "body": { "webhook": { "headers": { "x-internal-auth-key": "local" } } } },
        ],
    })
}

#[test]
fn the_sign_in_setup_has_only_the_installations_secrets() {
    let text = sign_in_setup(setup()).unwrap();

    for name in [
        INTERNAL_KEY,
        IDENTITY_API_KEY,
        JWT_KEY,
        IDENTITY_CLIENT,
        IDENTITY_ADMIN,
    ] {
        assert!(text.contains(&required(name)), "{name}");
    }
    assert!(text.contains("$$5"), "another `$` is not a value: {text}");
    assert!(!text.contains(identity::FUSIONAUTH_API_KEY));
    assert!(!text.contains("generated-per-stack-jwt-secret"));
    assert!(!text.contains(crate::local::kickstart::ADMIN_PASSWORD));
}

#[test]
fn a_changed_sign_in_setup_stops_the_build() {
    let mut without_webhook = setup();
    without_webhook["requests"].as_array_mut().unwrap().pop();
    let mut without_jwt = setup();
    without_jwt["requests"].as_array_mut().unwrap().remove(0);

    assert!(sign_in_setup(without_webhook).is_err());
    assert!(sign_in_setup(without_jwt).is_err());
    assert!(sign_in_setup(serde_json::json!({ "requests": [] })).is_err());
}

#[test]
fn a_published_value_that_is_left_stops_the_build() {
    let published = BTreeMap::from([
        (
            "INTERNAL_API_KEY".to_owned(),
            "a-published-value".to_owned(),
        ),
        ("PORT".to_owned(), "a-port-that-is-long".to_owned()),
    ]);

    assert!(refuse_published("nothing here, a-port-that-is-long", &published).is_ok());
    for text in [
        "key: a-published-value",
        "postgres://user:password@db",
        "-----BEGIN RSA PRIVATE KEY-----",
    ] {
        assert!(refuse_published(text, &published).is_err(), "{text}");
    }
}
