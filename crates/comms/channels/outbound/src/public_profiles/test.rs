use super::*;
use rox_db_migrator::ROX_DB_MIGRATIONS;

#[test]
fn stored_links_are_read_as_bare_urls_and_with_labels() {
    let link = |label: &str, url: &str| PublicProfileLink {
        label: label.to_owned(),
        url: url.to_owned(),
    };
    assert_eq!(
        parse_stored_links(
            r#"["https://www.example.com/me?a=1", {"label": "Blog", "url": "https://blog.example.com"}]"#
        ),
        vec![
            link("example.com", "https://www.example.com/me?a=1"),
            link("Blog", "https://blog.example.com"),
        ]
    );
    assert_eq!(
        parse_stored_links(
            r#"["https://rox.one@evil.example/", "https://evil.example\\@rox.one"]"#
        ),
        vec![
            link("evil.example", "https://rox.one@evil.example/"),
            link("evil.example", r"https://evil.example\@rox.one"),
        ]
    );
    assert!(parse_stored_links("[]").is_empty());
    assert!(parse_stored_links("not json").is_empty());
}

/// Saving a page's settings, a new slug included, edits that page and leaves
/// its text and whether it is public alone,
/// for a page of a document and for one without an entity.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn saving_page_settings_keeps_the_text_and_the_publication(pool: PgPool) {
    let store = PgPublicProfileStore::new(pool);
    let owner = ProfileOwner::account(Uuid::now_v7());
    let now = Utc::now();
    let page = |id, entity_id, title: &str, text: Option<&str>, published_at| PublishedPageRecord {
        id,
        owner,
        entity_id,
        entity_kind: "document".to_owned(),
        slug: format!("{}-{}", title.to_lowercase(), u8::from(entity_id.is_some())),
        custom_title: title.to_owned(),
        description: None,
        content_snapshot: text.map(str::to_owned),
        show_on_profile: true,
        custom_domain_id: None,
        published_at,
        unpublished_at: None,
        created_at: now,
        updated_at: now,
    };

    for entity_id in [Some(Uuid::now_v7()), None] {
        let id = Uuid::now_v7();
        let published = store
            .publish_page(page(id, entity_id, "Plan", Some("Text"), Some(now)), now)
            .await
            .unwrap()
            .page;
        let live = store
            .publish_page(page(id, entity_id, "Live", None, None), now)
            .await
            .unwrap()
            .page;
        assert_eq!(live.id, published.id);
        assert_eq!(live.custom_title, "Live");
        assert_eq!(live.content_snapshot.as_deref(), Some("Text"));
        assert_eq!(live.published_at, published.published_at);
        assert!(live.is_active(now + chrono::Duration::seconds(1)));

        store.unpublish_page(owner, &live.slug, now).await.unwrap();
        let edited = store
            .publish_page(page(id, entity_id, "Edited", None, None), now)
            .await
            .unwrap()
            .page;
        assert_eq!(edited.custom_title, "Edited");
        assert!(edited.unpublished_at.is_some());

        let again = store
            .publish_page(page(id, entity_id, "Again", Some(""), Some(now)), now)
            .await
            .unwrap()
            .page;
        assert_eq!(again.unpublished_at, None);
        assert_eq!(again.content_snapshot.as_deref(), Some(""));
    }
}
