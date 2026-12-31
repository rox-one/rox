use super::*;

const LOGIN: SmtpSettings<'static> = SmtpSettings {
    host: Some("smtp.example.com"),
    port: None,
    username: Some("resend"),
    password: Some("api-key"),
    tls: None,
};

#[test]
fn a_relay_is_used_only_with_a_login() {
    assert!(relay(LOGIN).unwrap().is_some());

    let host_and_port_only = SmtpSettings {
        host: Some("mailpit"),
        port: Some("1025"),
        ..Default::default()
    };
    for settings in [SmtpSettings::default(), host_and_port_only] {
        assert!(relay(settings).unwrap().is_none());
    }
}

#[test]
fn half_a_login_fails_startup() {
    let incomplete = [
        SmtpSettings {
            password: Some(""),
            ..LOGIN
        },
        SmtpSettings {
            username: None,
            ..LOGIN
        },
        SmtpSettings {
            host: None,
            ..LOGIN
        },
    ];
    for settings in incomplete {
        assert!(relay(settings).is_err());
    }
}

#[test]
fn a_port_that_is_no_number_fails_startup() {
    let settings = SmtpSettings {
        port: Some("smtp"),
        ..LOGIN
    };
    assert!(relay(settings).is_err());
}

#[test]
fn the_configured_sender_replaces_the_one_built_from_the_environment() {
    let address = |configured| sender(configured, "macro.local", Environment::Local);

    assert_eq!(address(None).unwrap(), "no-reply-local@macro.local");
    assert_eq!(address(Some("")).unwrap(), "no-reply-local@macro.local");
    assert_eq!(
        address(Some("no-reply@rox.one")).unwrap(),
        "no-reply@rox.one"
    );
    assert!(address(Some("Rox <no-reply@rox.one>")).is_err());
    assert!(address(Some("rox.one")).is_err());
}

#[test]
fn deployed_environments_keep_their_default_sender() {
    let address = |environment| sender(None, "rox.one", environment).unwrap();

    assert_eq!(address(Environment::Production), "no-reply@rox.one");
    assert_eq!(address(Environment::Develop), "no-reply-dev@rox.one");
}

#[test]
fn types_are_turned_off_by_name_and_a_misspelled_one_fails_startup() {
    assert!(types_off("").unwrap().is_empty());
    assert_eq!(
        types_off(" colleague_joined_rox, invite_to_macro,").unwrap(),
        HashSet::from(["colleague_joined_rox".into(), "invite_to_macro".into()])
    );
    for refused in ["colleague_joined", "account_manager_notice"] {
        assert!(types_off(refused).is_err());
    }
}
