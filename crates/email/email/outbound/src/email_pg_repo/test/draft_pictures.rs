//! Which pictures a saved draft keeps, by who saved it.

use super::sending_inbox::{MESSAGE_IN_ALT, PRIMARY_INBOX, caller, reply_input, service};
use super::*;
use agent_attribution::context::as_program;
use base64::Engine;
use base64::engine::general_purpose::URL_SAFE_NO_PAD;
use email_core::models::{CreateDraftInput, SendingInboxRequest};

const PICTURE: &str = r#"<p><img src="https://pictures.example/a.png" alt="Chart"></p>"#;
const LINK: &str =
    r#"<p><a href="https://pictures.example/a.png" rel="noopener noreferrer">Chart</a></p>"#;

fn draft(db_id: Option<Uuid>, html: &str) -> CreateDraftInput {
    CreateDraftInput {
        db_id,
        replying_to_id: None,
        body_text: None,
        body_html: Some(URL_SAFE_NO_PAD.encode(html)),
        ..reply_input(MESSAGE_IN_ALT)
    }
}

async fn stored(pool: &Pool<Postgres>, id: Uuid) -> anyhow::Result<Option<String>> {
    Ok(
        sqlx::query_scalar("SELECT body_html_sanitized FROM email_messages WHERE id = $1")
            .bind(id)
            .fetch_one(pool)
            .await?,
    )
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../../../../fixtures", scripts("email_sending_inbox"))
)]
async fn a_program_adds_links_and_keeps_a_persons_pictures(
    pool: Pool<Postgres>,
) -> anyhow::Result<()> {
    let service = service(pool.clone());
    let inbox = service
        .resolve_sending_inbox_impl(caller(), SendingInboxRequest::default())
        .await?;
    assert_eq!(inbox.link.id, PRIMARY_INBOX);
    let save = |input| service.create_draft_impl(&inbox.link, &inbox.accessible_inboxes, input);

    let programs = as_program(save(draft(None, PICTURE))).await?;
    assert_eq!(
        stored(&pool, programs.db_id).await?.as_deref(),
        Some(LINK),
        "a program's draft holds a link"
    );

    let persons = save(draft(None, PICTURE)).await?;
    assert_eq!(
        stored(&pool, persons.db_id).await?.as_deref(),
        Some(PICTURE),
        "a person's draft holds the picture"
    );

    let edited = format!(r#"{PICTURE}<img src="https://pictures.example/new.png" alt="New">"#);
    as_program(save(draft(Some(persons.db_id), &edited))).await?;
    assert_eq!(
        stored(&pool, persons.db_id).await?,
        Some(format!(
            r#"{PICTURE}<a href="https://pictures.example/new.png" rel="noopener noreferrer">New</a>"#
        )),
        "a program's edit keeps the picture the draft had"
    );
    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../../../../fixtures", scripts("email_sending_inbox"))
)]
async fn a_program_keeps_the_pictures_of_the_reply_it_takes_over(
    pool: Pool<Postgres>,
) -> anyhow::Result<()> {
    let service = service(pool.clone());
    let inbox = service
        .resolve_sending_inbox_impl(
            caller(),
            SendingInboxRequest {
                requested_address: None,
                replying_to_id: Some(MESSAGE_IN_ALT),
            },
        )
        .await?;
    let reply = |html| CreateDraftInput {
        replying_to_id: Some(MESSAGE_IN_ALT),
        ..draft(None, html)
    };
    let save = |input| service.create_draft_impl(&inbox.link, &inbox.accessible_inboxes, input);

    let persons = save(reply(PICTURE)).await?;
    let programs = as_program(save(reply(PICTURE))).await?;

    assert_eq!(programs.db_id, persons.db_id, "the reply draft is reused");
    assert_eq!(
        stored(&pool, persons.db_id).await?.as_deref(),
        Some(PICTURE)
    );
    Ok(())
}
