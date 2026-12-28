use super::*;

fn team(name: &str, slug: &str) -> SupportClient {
    SupportClient {
        owner: SupportOwner::Team(Uuid::nil()),
        name: name.into(),
        slug: slug.into(),
    }
}

#[test]
fn a_channel_is_named_after_the_team_whatever_its_handle() {
    for handle in ["ACME", "MACRO"] {
        assert_eq!(
            team("Acme Inc", handle).channel_name(),
            "Служба поддержки x Acme Inc"
        );
    }
}

#[test]
fn a_persons_channel_is_named_after_their_handle() {
    let person = SupportClient {
        owner: SupportOwner::Person("macro|sam@example.com".into()),
        ..team("Sam Lee", "sam")
    };
    assert_eq!(person.channel_name(), "Служба поддержки x sam");
}

#[test]
fn a_long_name_fits_the_column() {
    assert_eq!(
        team(&"я".repeat(400), "MACRO")
            .channel_name()
            .chars()
            .count(),
        MAX_CHANNEL_NAME_CHARS
    );
}

#[test]
fn settings_accept_several_operators() {
    let settings =
        SupportSettings::parse("support@example.com", "one@example.com, two@example.com,").unwrap();
    assert_eq!(settings.operators.len(), 2);
    assert!(SupportSettings::parse("not an address", "").is_err());
}
