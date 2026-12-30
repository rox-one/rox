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

/// A claim without proof blocks nobody, and a proven one takes the hostname
/// over from the owner who had it.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_hostname_belongs_to_the_claim_that_was_proven_last(pool: PgPool) {
    let store = PgPublicProfileStore::new(pool);
    let now = Utc::now();
    let claim = |owner| CustomDomainRecord {
        id: Uuid::now_v7(),
        owner,
        hostname: "notes.example.com".to_owned(),
        verification_token: "token".to_owned(),
        status: CustomDomainStatus::PendingDns,
        root_page_slug: None,
        verified_at: None,
        created_at: now,
        updated_at: now,
    };
    let first = ProfileOwner::account(Uuid::now_v7());
    let second = ProfileOwner::account(Uuid::now_v7());

    let first_claim = store.create_custom_domain(claim(first)).await.unwrap();
    let second_claim = store.create_custom_domain(claim(second)).await.unwrap();
    assert!(matches!(
        store.create_custom_domain(claim(first)).await,
        Err(PublicProfileError::VersionConflict { .. })
    ));
    let serving = || async {
        let domain = store.get_verified_custom_domain("notes.example.com").await;
        domain.unwrap().map(|domain| domain.id)
    };
    assert_eq!(serving().await, None);

    for (owner, domain_id) in [(first, first_claim.id), (second, second_claim.id)] {
        store
            .set_custom_domain_status(
                owner,
                domain_id,
                CustomDomainStatus::Verified,
                Some(now),
                now,
            )
            .await
            .unwrap();
        assert_eq!(serving().await, Some(domain_id));
    }
    let displaced = store.get_custom_domain_by_id(first_claim.id).await.unwrap();
    let displaced = displaced.unwrap();
    assert_eq!(displaced.status, CustomDomainStatus::Failed);
    assert_ne!(displaced.verification_token, first_claim.verification_token);
}
