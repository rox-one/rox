//! People named by address in person fields.

use super::*;

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_person_named_by_address_is_the_account_that_signs_in_with_it(pool: PgPool) {
    let Fixture {
        workflows,
        acme,
        globex,
        ..
    } = fixture(&pool).await;
    // The member's address is not the one in their id.
    sqlx::query!(
        r#"UPDATE "User" SET email = 'signs-in-here@example.com' WHERE id = $1"#,
        MEMBER
    )
    .execute(&pool)
    .await
    .unwrap();
    let owner = viewer(OWNER);
    let member = FieldValue::References(vec![MEMBER.into()]);
    let id = sales(&workflows, PipelineSharing::Team)
        .await
        .pipeline
        .pipeline
        .id;
    let entry = |record, person| EntryAddition {
        record: Some(RecordTarget::Id(record)),
        set: vec![set("Owner", person)],
    };
    let added = workflows
        .add(
            &owner,
            id,
            vec![
                entry(acme, "Signs-In-Here@example.com"),
                entry(globex, "nobody@example.com"),
            ],
            false,
        )
        .await
        .unwrap()
        .added;
    assert_eq!(field(&added[0], "Owner"), Some(&member));
    assert_eq!(
        field(&added[1], "Owner"),
        Some(&FieldValue::References(vec![
            "macro|nobody@example.com".into()
        ])),
        "someone without an account keeps the id built from their address"
    );

    workflows
        .update(
            &owner,
            id,
            vec![EntryUpdate {
                target: EntryTarget::Entry(added[1].entry_id),
                set: vec![set("Owner", "macro|signs-in-here@example.com")],
            }],
            None,
        )
        .await
        .unwrap();
    let found = workflows
        .find(
            &owner,
            id,
            EntryQuery {
                filters: vec![set("Owner", "signs-in-here@example.com")],
                limit: 50,
                ..Default::default()
            },
        )
        .await
        .unwrap()
        .entries;
    assert_eq!(found.len(), 2);
    assert!(
        found
            .iter()
            .all(|entry| field(entry, "Owner") == Some(&member))
    );
}
