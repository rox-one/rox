use agent_mailbox_core::models::MailboxAddress;
use shared_types::user::AccountStatus;

use super::*;

/// Ada's mailbox is ready; Bo's is not made yet.
struct Mailboxes {
    unavailable: bool,
}

impl MailboxAddresses for Mailboxes {
    type Err = std::io::Error;

    async fn ready_addresses(
        &self,
        agents: &[RoxUserIdStr<'_>],
    ) -> Result<Vec<MailboxAddress>, Self::Err> {
        if self.unavailable {
            return Err(std::io::Error::other("database down"));
        }

        let asked: Vec<&str> = agents.iter().map(|agent| agent.as_ref()).collect();
        assert_eq!(
            asked,
            vec![
                "macro|ada-1@agents.macro.invalid",
                "macro|bo-2@agents.macro.invalid"
            ],
            "only agent teammates' mailboxes are read, in one batch"
        );

        Ok(vec![MailboxAddress {
            agent: RoxUserIdStr::parse_from_str("macro|ada-1@agents.macro.invalid")
                .unwrap()
                .into_owned(),
            address: "ada@agents.example.com".to_owned(),
        }])
    }
}

/// Lin is shown by a Rox address; everybody else by their own.
struct People {
    unavailable: bool,
}

impl PersonAddresses for People {
    type Err = std::io::Error;

    async fn chosen_addresses(
        &self,
        people: &[String],
    ) -> Result<HashMap<String, String>, Self::Err> {
        if self.unavailable {
            return Err(std::io::Error::other("database down"));
        }

        Ok(people
            .iter()
            .filter(|id| *id == "macro|lin.private@example.com")
            .map(|id| (id.clone(), "lin@rox.one".to_owned()))
            .collect())
    }
}

fn name(id: &str) -> UserName {
    UserName {
        id: id.to_owned(),
        first_name: None,
        last_name: None,
        is_agent: false,
        status: AccountStatus::Active,
        email: None,
        title: None,
    }
}

#[tokio::test]
async fn an_agent_shows_its_mailbox_address_and_a_person_their_email() {
    let shown = ShownEmails::new(
        Mailboxes { unavailable: false },
        People { unavailable: false },
    );
    let mut names = vec![
        name("macro|Grace@Example.com"),
        name("macro|ada-1@agents.macro.invalid"),
        name("macro|bo-2@agents.macro.invalid"),
        name("0190c1a2-0000-7000-8000-000000000000"),
    ];

    shown.fill(&mut names).await;

    let emails: Vec<Option<&str>> = names.iter().map(|name| name.email.as_deref()).collect();
    assert_eq!(
        emails,
        vec![
            Some("Grace@Example.com"),
            Some("ada@agents.example.com"),
            None,
            None,
        ],
        "a person's email is unchanged, an agent without a mailbox shows none, \
         and an id that is not an account id shows none"
    );
}

#[tokio::test]
async fn agents_show_no_address_when_mailboxes_cannot_be_read() {
    let shown = ShownEmails::new(
        Mailboxes { unavailable: true },
        People { unavailable: false },
    );

    let emails = shown
        .emails(&[
            "macro|grace@example.com",
            "macro|ada-1@agents.macro.invalid",
        ])
        .await;

    assert_eq!(
        emails,
        vec![Some("grace@example.com".to_owned()), None],
        "the names still answer, and the placeholder is never shown"
    );
}

#[tokio::test]
async fn a_person_who_chose_a_rox_address_never_shows_the_one_they_sign_in_with() {
    let shown = ShownEmails::new(
        Mailboxes { unavailable: false },
        People { unavailable: false },
    );

    let emails = shown
        .emails(&["macro|Lin.Private@example.com", "macro|grace@example.com"])
        .await;

    assert_eq!(
        emails,
        vec![
            Some("lin@rox.one".to_owned()),
            Some("grace@example.com".to_owned()),
        ]
    );
}

#[tokio::test]
async fn nobodys_email_is_shown_while_their_choice_cannot_be_read() {
    let shown = ShownEmails::new(
        Mailboxes { unavailable: false },
        People { unavailable: true },
    );

    let emails = shown.emails(&["macro|lin.private@example.com"]).await;

    assert_eq!(emails, vec![None]);
}

#[tokio::test]
async fn a_chosen_address_never_falls_back_to_the_sign_in_one() {
    let shown =
        |unavailable| ShownEmails::new(Mailboxes { unavailable: false }, People { unavailable });

    let lin = "macro|Lin.Private@example.com";
    assert_eq!(
        shown(false).chosen(lin).await.as_deref(),
        Some("lin@rox.one")
    );
    assert_eq!(shown(false).chosen("macro|max@example.com").await, None);
    assert_eq!(shown(true).chosen(lin).await, None);
}
