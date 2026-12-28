use {entity_access_core::models::EntityAccessAuth, entity_access_core::models::EntityType};

use super::handle::{
    count_occurrences, delete_if_in_trash, document_and_owner, document_cleanup_receipt,
    still_in_trash, trashed_before,
};
use aws_sdk_sqs::types::{Message, MessageAttributeValue};
use model_owner::Owner;
use rox_db_migrator::ROX_DB_MIGRATIONS;

fn deletion_message(owner: Option<&str>) -> Message {
    let mut message = Message::builder().message_attributes(
        "document_id",
        MessageAttributeValue::builder()
            .data_type("String")
            .string_value("01900000-0000-7000-8000-000000000001")
            .build()
            .unwrap(),
    );
    if let Some(owner) = owner {
        message = message.message_attributes(
            "user_id",
            MessageAttributeValue::builder()
                .data_type("String")
                .string_value(owner)
                .build()
                .unwrap(),
        );
    }
    message.build()
}

#[test]
fn deletion_message_preserves_owner_for_shared_s3_prefix() {
    for principal in [
        "macro|user@example.com",
        "bot|01900000-0000-7000-8000-000000000002",
        "01900000-0000-7000-8000-000000000003",
    ] {
        let message = deletion_message(Some(principal));
        let (document_id, owner) =
            document_and_owner(message.message_attributes().unwrap()).unwrap();
        let owner = owner.unwrap();

        assert_eq!(owner, Owner::from_principal_str(principal).unwrap());
        assert_eq!(
            s3_key::build_cloud_storage_bucket_document_prefix(&owner, document_id),
            format!("{principal}/{document_id}"),
        );
    }
}

#[test]
fn deletion_message_without_owner_requires_database_lookup() {
    let message = deletion_message(None);
    let (_, owner) = document_and_owner(message.message_attributes().unwrap()).unwrap();
    assert!(owner.is_none());
}

#[test]
fn deletion_message_rejects_invalid_owner() {
    let message = deletion_message(Some("bot|not-a-uuid"));
    assert!(document_and_owner(message.message_attributes().unwrap()).is_err());
}

#[test]
fn document_cleanup_receipt_is_internal_for_the_document() {
    let document_id = "410ee0f3-80df-4ae7-b9a6-5c87fe5408af";

    let receipt = document_cleanup_receipt(document_id);

    assert_eq!(receipt.entity().entity_id, document_id);
    assert_eq!(receipt.entity().entity_type, EntityType::Document);
    assert!(matches!(receipt.auth(), EntityAccessAuth::Internal));
}

#[test]
fn test_count_occurrences() {
    let shas = vec![
        "a1b2c3".to_string(),
        "d4e5f6".to_string(),
        "a1b2c3".to_string(),
        "g7h8i9".to_string(),
        "a1b2c3".to_string(),
        "d4e5f6".to_string(),
    ];

    let mut result = count_occurrences(shas);
    result.sort();
    assert_eq!(
        result,
        vec![
            ("a1b2c3".to_string(), 3),
            ("d4e5f6".to_string(), 2),
            ("g7h8i9".to_string(), 1),
        ]
    );
}

#[tokio::test]
async fn failed_property_cleanup_keeps_deletion_and_acknowledgement_pending() {
    for failure in ["Task dependencies changed; retry", "database unavailable"] {
        let completed = std::cell::Cell::new(false);
        let result = super::handle::complete_after_property_cleanup(
            async { Err(anyhow::anyhow!(failure)) },
            async {
                completed.set(true);
                Ok(())
            },
        )
        .await;
        assert!(result.is_err());
        assert!(!completed.get());
    }
    let completed = std::cell::Cell::new(false);
    super::handle::complete_after_property_cleanup(async { Ok(()) }, async {
        completed.set(true);
        Ok(())
    })
    .await
    .unwrap();
    assert!(completed.get());
}

#[test]
fn a_delete_holds_for_the_time_its_sender_set() {
    let mut attributes = deletion_message(None).message_attributes().unwrap().clone();
    assert_eq!(trashed_before(&attributes).unwrap(), None);

    let mut set = |value: &str| {
        attributes.insert(
            "trashed_before".to_string(),
            MessageAttributeValue::builder()
                .data_type("String")
                .string_value(value)
                .build()
                .unwrap(),
        );
        trashed_before(&attributes)
    };
    assert_eq!(
        set("2026-02-01T00:00:00+00:00").unwrap(),
        Some("2026-02-01T00:00:00Z".parse().unwrap())
    );
    assert!(
        set("yesterday").is_err(),
        "an unreadable time must not erase"
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn only_a_document_trashed_since_then_is_still_in_trash(pool: sqlx::PgPool) {
    sqlx::query(
        r#"INSERT INTO "Document" (id, name, owner, "deletedAt") VALUES
           ('expired', 'a', 'macro|owner@example.com', '2026-01-01'),
           ('restored', 'b', 'macro|owner@example.com', NULL),
           ('trashed-again', 'c', 'macro|owner@example.com', '2026-02-02')"#,
    )
    .execute(&pool)
    .await
    .unwrap();
    let cutoff = "2026-02-01T00:00:00Z".parse().unwrap();
    for (document_id, expected) in [
        ("expired", true),
        ("restored", false),
        ("trashed-again", false),
        ("already-gone", true),
    ] {
        assert_eq!(
            still_in_trash(&pool, document_id, cutoff).await.unwrap(),
            expected,
            "{document_id}"
        );
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_delete_checks_the_trash_again(pool: sqlx::PgPool) {
    sqlx::query(
        r#"INSERT INTO "Document" (id, name, owner, "deletedAt") VALUES
           ('00000000-0000-4000-8000-000000000001', 'a', 'macro|owner@example.com', '2026-01-01'),
           ('00000000-0000-4000-8000-000000000002', 'b', 'macro|owner@example.com', NULL)"#,
    )
    .execute(&pool)
    .await
    .unwrap();
    let cutoff = "2026-02-01T00:00:00Z".parse().unwrap();
    for (document_id, expected) in [
        ("00000000-0000-4000-8000-000000000001", true),
        ("00000000-0000-4000-8000-000000000002", false),
    ] {
        assert_eq!(
            delete_if_in_trash(&pool, document_id, cutoff)
                .await
                .unwrap(),
            expected
        );
    }
    let left: Vec<String> = sqlx::query_scalar(r#"SELECT id FROM "Document""#)
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(left, ["00000000-0000-4000-8000-000000000002"]);
}
