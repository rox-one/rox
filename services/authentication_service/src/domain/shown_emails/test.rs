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
            vec![ADA, BO],
            "only agent teammates' mailboxes are read, in one batch"
        );

        Ok(vec![MailboxAddress {
            agent: RoxUserIdStr::parse_from_str(ADA).unwrap().into_owned(),
            address: "ada@agents.example.com".to_owned(),
        }])
    }
}

/// Lin is written to at a Rox address, Grace only has one, Max has no handle.
/// Nobody else ever had an account.
struct People {
    unavailable: bool,
}

impl PersonAddresses for People {
    type Err = std::io::Error;

    async fn rox_addresses(
        &self,
        people: &[String],
    ) -> Result<HashMap<String, Option<RoxAddress>>, Self::Err> {
        if self.unavailable {
            return Err(std::io::Error::other("database down"));
        }

        Ok(people
            .iter()
            .filter_map(|id| {
                let (address, takes_mail) = match id.as_str() {
                    LIN => ("lin@rox.one", true),
                    GRACE => ("grace@rox.one", false),
                    MAX => return Some((id.clone(), None)),
                    _ => return None,
                };
                let address = address.to_owned();
                Some((
                    id.clone(),
                    Some(RoxAddress {
                        address,
                        takes_mail,
                    }),
                ))
            })
            .collect())
    }

    async fn sign_in_address(&self, id: &str) -> Result<Option<String>, Self::Err> {
        if self.unavailable {
            return Err(std::io::Error::other("database down"));
        }
        Ok((id == QUINN).then(|| "quinn@example.com".to_owned()))
    }
}

const LIN: &str = "macro|lin.private@example.com";
const GRACE: &str = "macro|grace@example.com";
const MAX: &str = "macro|max@example.com";
/// An id that holds no address of the person's.
const QUINN: &str = "macro|0b6d9d0e-2f1c-4f0e-9a51-6f1f5d8f7a10@people.example.com";
const ADA: &str = "macro|ada-1@agents.macro.invalid";
const BO: &str = "macro|bo-2@agents.macro.invalid";

fn name(id: &str) -> UserName {
    UserName {
        id: id.to_owned(),
        first_name: None,
        last_name: None,
        is_agent: false,
        status: AccountStatus::Active,
        email: None,
        shown_email: None,
        title: None,
    }
}

fn shown_emails(mailboxes_down: bool, people_down: bool) -> ShownEmails<Mailboxes, People> {
    ShownEmails::new(
        Mailboxes {
            unavailable: mailboxes_down,
        },
        People {
            unavailable: people_down,
        },
    )
}

/// The address each name shows, and whether it takes mail.
async fn filled(
    shown: ShownEmails<Mailboxes, People>,
    mut names: Vec<UserName>,
) -> Vec<Option<(String, bool)>> {
    shown.fill(&mut names).await;
    names
        .into_iter()
        .map(|name| {
            let takes_mail = name.email.is_some();
            assert!(!takes_mail || name.email == name.shown_email);
            Some((name.shown_email?, takes_mail))
        })
        .collect()
}

fn address(address: &str, takes_mail: bool) -> Option<(String, bool)> {
    Some((address.to_owned(), takes_mail))
}

#[tokio::test]
async fn nobody_is_shown_by_the_address_they_sign_in_with() {
    let names = ["macro|Lin.Private@Example.com", GRACE, MAX, ADA, BO].map(name);
    let not_an_account = name("0190c1a2-0000-7000-8000-000000000000");

    let shown = filled(
        shown_emails(false, false),
        names.into_iter().chain([not_an_account]).collect(),
    )
    .await;

    assert_eq!(
        shown,
        vec![
            address("lin@rox.one", true),
            address("grace@rox.one", false),
            None,
            address("ada@agents.example.com", true),
            None,
            None,
        ],
        "a person without a handle, an agent without a mailbox and an id that \
         is not an account id show none"
    );
}

#[tokio::test]
async fn someone_invited_by_address_keeps_it_until_they_have_an_account() {
    let invited = UserName {
        status: AccountStatus::NoAccount,
        ..name("macro|New.Person@example.com")
    };

    assert_eq!(
        filled(shown_emails(false, false), vec![invited]).await,
        vec![address("New.Person@example.com", true)]
    );
}

#[tokio::test]
async fn a_deleted_person_is_not_taken_for_an_invited_one() {
    let deleted = |id| UserName {
        status: AccountStatus::NoAccount,
        ..name(id)
    };

    assert_eq!(
        filled(shown_emails(false, false), vec![deleted(MAX)]).await,
        vec![None]
    );
    assert_eq!(
        filled(shown_emails(false, true), vec![deleted(MAX)]).await,
        vec![None],
        "nor while it cannot be told"
    );
}

#[tokio::test]
async fn agents_show_no_address_when_mailboxes_cannot_be_read() {
    assert_eq!(
        filled(shown_emails(true, false), vec![name(LIN), name(ADA)]).await,
        vec![address("lin@rox.one", true), None],
        "the names still answer, and the placeholder is never shown"
    );
}

#[tokio::test]
async fn nobodys_email_is_shown_while_their_address_cannot_be_read() {
    assert_eq!(
        filled(shown_emails(false, true), vec![name(LIN), name(MAX)]).await,
        vec![None, None]
    );
}

#[tokio::test]
async fn a_chosen_address_never_falls_back_to_the_sign_in_one() {
    let lin = "macro|Lin.Private@example.com";
    let chosen = async |down, id| shown_emails(false, down).chosen(id).await;

    assert_eq!(chosen(false, lin).await.as_deref(), Some("lin@rox.one"));
    assert_eq!(chosen(false, GRACE).await, None, "she did not choose it");
    assert_eq!(chosen(false, MAX).await, None);
    assert_eq!(chosen(true, lin).await, None);
}

#[tokio::test]
async fn people_see_their_own_address() {
    let own = async |id| shown_emails(false, false).own(id).await;

    assert_eq!(own(LIN).await.as_deref(), Some("lin@rox.one"));
    assert_eq!(own(GRACE).await.as_deref(), Some("grace@example.com"));
    assert_eq!(own(MAX).await.as_deref(), Some("max@example.com"));
    assert_eq!(
        own(QUINN).await.as_deref(),
        Some("quinn@example.com"),
        "read from the account, not from the id"
    );
}
