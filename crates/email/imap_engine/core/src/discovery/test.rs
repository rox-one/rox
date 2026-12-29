use super::*;
#[test]
fn independent_icloud_usernames_and_submission_security() {
    let address = format!("user@{}", "icloud.com");
    let identity = rox_user_id::email::EmailStr::parse_from_str(&address).unwrap();
    let d = discover(&identity.0).unwrap();
    let (imap, smtp) = (d.imap.unwrap(), d.smtp.unwrap());
    assert_eq!(imap.username, "user");
    assert_eq!(smtp.username, address);
    assert_eq!((smtp.port, smtp.tls), (587, TlsMode::StartTls));
}
#[test]
fn custom_domain_matches_exact_provider_suffix_and_supports_regional_workmail() {
    let identity = rox_user_id::email::EmailStr::parse_from_str("user@company.example").unwrap();
    let email = &identity.0;
    assert!(discover(email).unwrap().imap.is_none());
    assert_eq!(
        from_mx(email, "INBOUND-SMTP.us-east-1.amazonaws.com.")
            .unwrap()
            .unwrap()
            .imap
            .unwrap()
            .host,
        "imap.mail.us-east-1.awsapps.com"
    );
    assert_eq!(
        from_mx(email, "aspmx.l.google.com").unwrap().unwrap().steer,
        Some(DiscoverySteer::Gmail)
    );
    assert!(
        from_mx(email, "l.google.com.unrelated.example")
            .unwrap()
            .is_none()
    );
}

#[test]
fn fastmail_discovery_preserves_the_validated_identity_in_both_usernames() {
    let address =
        rox_user_id::email::EmailStr::try_from(format!("User+Tag@{}", "fastmail.com")).unwrap();
    let settings = discover(&address.0).unwrap();
    let imap = settings.imap.unwrap();
    let smtp = settings.smtp.unwrap();
    assert_eq!(imap.username, address.0.email_str());
    assert_eq!(smtp.username, address.0.email_str());
    assert_eq!(imap.host, "imap.fastmail.com");
    assert_eq!((imap.port, imap.tls), (993, TlsMode::Implicit));
    assert_eq!(smtp.host, "smtp.fastmail.com");
    assert!(settings.steer.is_none());
}

#[test]
fn mail_ru_domains_offer_tls_mail_settings_and_app_password_help() {
    for domain in ["mail.ru", "inbox.ru", "bk.ru", "list.ru", "internet.ru"] {
        let address = rox_user_id::email::EmailStr::try_from(format!("User+Tag@{domain}")).unwrap();
        let settings = discover(&address.0).unwrap();
        assert_eq!(settings.provider.as_deref(), Some("Mail.ru"));
        assert_eq!(
            settings.help_url.as_deref(),
            Some("https://help.mail.ru/mail/login/mailer/")
        );
        assert!(settings.steer.is_none());
        assert!(!settings.host_confirmation_required);

        let imap = settings.imap.unwrap();
        let smtp = settings.smtp.unwrap();
        assert_eq!(imap.username, address.0.email_str());
        assert_eq!(smtp.username, address.0.email_str());
        assert_eq!(imap.host, "imap.mail.ru");
        assert_eq!((imap.port, imap.tls), (993, TlsMode::Implicit));
        assert_eq!(smtp.host, "smtp.mail.ru");
        assert_eq!((smtp.port, smtp.tls), (465, TlsMode::Implicit));
    }
}

#[test]
fn yandex_domains_offer_existing_tls_settings_and_app_password_help() {
    for domain in ["yandex.com", "yandex.ru", "yandex.by", "yandex.kz", "ya.ru"] {
        let address = rox_user_id::email::EmailStr::try_from(format!("user@{domain}")).unwrap();
        let settings = discover(&address.0).unwrap();
        assert_eq!(settings.provider.as_deref(), Some("Yandex"));
        assert!(settings.help_url.is_some());
        assert!(settings.steer.is_none());
        assert!(!settings.host_confirmation_required);

        let imap = settings.imap.unwrap();
        let smtp = settings.smtp.unwrap();
        assert_eq!(imap.username, address.0.email_str());
        assert_eq!(smtp.username, address.0.email_str());
        assert_eq!(imap.host, "imap.yandex.com");
        assert_eq!((imap.port, imap.tls), (993, TlsMode::Implicit));
        assert_eq!(smtp.host, "smtp.yandex.com");
        assert_eq!((smtp.port, smtp.tls), (465, TlsMode::Implicit));
    }
}

#[test]
fn vk_mail_is_not_the_mail_ru_imap_provider() {
    let identity = rox_user_id::email::EmailStr::parse_from_str("owner@vk.com").unwrap();
    let settings = discover(&identity.0).unwrap();
    assert_eq!(settings.provider.as_deref(), Some("VK Mail"));
    assert_eq!(settings.steer, Some(DiscoverySteer::NoMailbox));
    assert!(settings.imap.is_none() && settings.smtp.is_none());
    assert_eq!(
        settings.help_url.as_deref(),
        Some("https://help.mail.ru/vkmail/faq/client/")
    );

    // Do not infer mailbox domains from a social-network domain migration.
    let unverified = rox_user_id::email::EmailStr::parse_from_str("owner@vk.ru").unwrap();
    let unknown = discover(&unverified.0).unwrap();
    assert!(unknown.provider.is_none() && unknown.imap.is_none() && unknown.smtp.is_none());
}

#[test]
fn proton_direct_and_custom_domains_never_offer_remote_mail_endpoints() {
    for domain in ["proton.me", "protonmail.com", "protonmail.ch", "pm.me"] {
        let identity = rox_user_id::email::EmailStr::try_from(format!("owner@{domain}")).unwrap();
        let settings = discover(&identity.0).unwrap();
        assert_eq!(settings.provider.as_deref(), Some("Proton Mail"));
        assert_eq!(settings.steer, Some(DiscoverySteer::NoMailbox));
        assert!(settings.imap.is_none() && settings.smtp.is_none());
    }
    let identity = rox_user_id::email::EmailStr::parse_from_str("owner@company.example").unwrap();
    for host in ["MAIL.PROTONMAIL.CH.", "mailsec.protonmail.ch"] {
        let settings = from_mx(&identity.0, host).unwrap().unwrap();
        assert_eq!(settings.provider.as_deref(), Some("Proton Mail"));
        assert_eq!(settings.steer, Some(DiscoverySteer::NoMailbox));
        assert!(settings.imap.is_none() && settings.smtp.is_none());
    }
    for spoof in [
        "mail.protonmail.ch.evil.example",
        "evilmail.protonmail.ch",
        "mailsec.protonmail.ch.evil.example",
    ] {
        assert!(from_mx(&identity.0, spoof).unwrap().is_none());
    }
}
