use super::*;

const PICTURE: Uuid = Uuid::from_u128(0xf1);
const SOUND: Uuid = Uuid::from_u128(0xf2);

fn attachment(entity_type: &str, entity_id: impl ToString) -> NewAttachment {
    NewAttachment {
        entity_type: entity_type.into(),
        entity_id: entity_id.to_string(),
        width: None,
        height: None,
    }
}

async fn post(
    repo: &PgMessageRepository,
    root: Option<Uuid>,
    attachments: Vec<NewAttachment>,
) -> Message {
    let mut create = command("message-doc-a", root, "with attachments");
    create.input.attachments = attachments;
    repo.create(create).await.unwrap()
}

async fn attachments_left(pool: &PgPool) -> i64 {
    sqlx::query_scalar("SELECT count(*) FROM comms_attachments")
        .fetch_one(pool)
        .await
        .unwrap()
}

async fn removed(pool: &PgPool) -> Vec<(Uuid, String)> {
    sqlx::query_as("SELECT file_id, user_id FROM comms_removed_files ORDER BY file_id, user_id")
        .fetch_all(pool)
        .await
        .unwrap()
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn deleting_a_message_removes_its_attachments_and_records_their_files(pool: PgPool) {
    setup(&pool).await;
    let repo = PgMessageRepository::new(pool.clone());
    let message = post(
        &repo,
        None,
        vec![
            attachment("static/image", PICTURE),
            attachment("static/audio", SOUND),
            attachment("static/image", "not-a-file-id"),
            attachment("document", "message-doc-b"),
        ],
    )
    .await;
    let kept = post(&repo, None, vec![attachment("static/image", PICTURE)]).await;

    repo.delete(&message.parent, MessageId::from_uuid(message.id))
        .await
        .unwrap();

    assert_eq!(
        removed(&pool).await,
        [(PICTURE, USER.to_owned()), (SOUND, USER.to_owned())]
    );
    assert_eq!(attachments_left(&pool).await, 1);
    let kept = repo
        .get(&kept.parent, MessageId::from_uuid(kept.id))
        .await
        .unwrap()
        .unwrap();
    assert_eq!(kept.attachments[0].entity_id, PICTURE.to_string());
    let waits: bool = sqlx::query_scalar(
        "SELECT bool_and(check_at > now() + interval '23 hours' AND attached_at <= now())
         FROM comms_removed_files",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(waits, "a file is looked at a day later");
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn deleting_a_thread_removes_the_attachments_of_its_replies(pool: PgPool) {
    setup(&pool).await;
    let repo = PgMessageRepository::new(pool.clone());
    let root = post(&repo, None, vec![attachment("static/image", PICTURE)]).await;
    post(
        &repo,
        Some(root.id),
        vec![attachment("static/audio", SOUND)],
    )
    .await;

    repo.delete_thread(&root.parent, root.id).await.unwrap();

    assert_eq!(attachments_left(&pool).await, 0);
    assert_eq!(
        removed(&pool).await,
        [(PICTURE, USER.to_owned()), (SOUND, USER.to_owned())]
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_edit_records_only_the_files_it_takes_away(pool: PgPool) {
    setup(&pool).await;
    let repo = PgMessageRepository::new(pool.clone());
    let picture = attachment("static/image", PICTURE);
    let message = post(
        &repo,
        None,
        vec![picture.clone(), attachment("static/audio", SOUND)],
    )
    .await;

    let edited = repo
        .edit(
            &message.parent,
            MessageId::from_uuid(message.id),
            EditMessage {
                notification_policy: Default::default(),
                content: "without the sound".into(),
                mentions: vec![],
                attachments: Some(vec![picture]),
                nonce: None,
            },
        )
        .await
        .unwrap();

    assert_eq!(edited.attachments.len(), 1);
    assert_eq!(removed(&pool).await, [(SOUND, USER.to_owned())]);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_file_let_go_of_twice_waits_from_the_last_time(pool: PgPool) {
    setup(&pool).await;
    let repo = PgMessageRepository::new(pool.clone());
    let picture = || vec![attachment("static/image", PICTURE)];
    let first = post(&repo, None, picture()).await;
    let second = post(&repo, None, picture()).await;
    repo.delete(&first.parent, MessageId::from_uuid(first.id))
        .await
        .unwrap();
    sqlx::query(
        "UPDATE comms_removed_files SET check_at = now() - interval '1 day', attached_at = '2026-01-01'",
    )
    .execute(&pool)
    .await
    .unwrap();

    repo.delete(&second.parent, MessageId::from_uuid(second.id))
        .await
        .unwrap();

    assert_eq!(removed(&pool).await.len(), 1);
    let as_expected: bool = sqlx::query_scalar(
        "SELECT check_at > now() AND attached_at = '2026-01-01' FROM comms_removed_files",
    )
    .fetch_one(&pool)
    .await
    .unwrap();
    assert!(as_expected);
}
