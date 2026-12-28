use super::*;
use rox_db_migrator::ROX_DB_MIGRATIONS;
use rox_kms::FakeKms;

async fn create_owner(db: &PgPool, email: &str) -> (Uuid, String) {
    let id = Uuid::now_v7();
    let actor = format!("macro|{email}");
    sqlx::query("INSERT INTO rox_user(id,username,email,stripe_customer_id) VALUES($1,$2,$2,$3)")
        .bind(id)
        .bind(email)
        .bind(id.to_string())
        .execute(db)
        .await
        .unwrap();
    sqlx::query(r#"INSERT INTO "User"(id,email,rox_user_id) VALUES($1,$2,$3)"#)
        .bind(&actor)
        .bind(email)
        .bind(id)
        .execute(db)
        .await
        .unwrap();
    (id, actor)
}
fn cipher() -> Arc<YandexGrantCipher<Arc<FakeKms>>> {
    Arc::new(YandexGrantCipher::new(
        Arc::new(FakeKms::new()),
        "alias/test-yandex".parse().unwrap(),
    ))
}
async fn attempt(store: &PgYandexStore<Arc<FakeKms>>, owner: Uuid) -> Uuid {
    let id = Uuid::now_v7();
    let pending = PendingYandexMail::restore(
        id,
        owner,
        (Utc::now() + Duration::minutes(10)).timestamp(),
        id,
        "a".repeat(43),
    )
    .unwrap();
    store.insert(pending).await.unwrap();
    id
}
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn pending_claim_is_once_and_owner_bound_and_clears_ciphertext(db: PgPool) {
    let (owner, actor) = create_owner(&db, "owner@example.com").await;
    let (other, _) = create_owner(&db, "other@example.com").await;
    let store = PgYandexStore::new(db.clone(), cipher()).for_start(
        actor,
        "https://app.rox.one/settings".into(),
        None,
    );
    let id = attempt(&store, owner).await;
    assert!(
        store
            .claim(id, other, Utc::now().timestamp())
            .await
            .is_err()
    );
    let (a, b) = tokio::join!(
        store.claim(id, owner, Utc::now().timestamp()),
        store.claim(id, owner, Utc::now().timestamp())
    );
    assert_ne!(a.is_ok(), b.is_ok());
    let cleared: bool = sqlx::query_scalar(
        "SELECT sealed_pkce IS NULL FROM yandex_mail_oauth_attempts WHERE id=$1",
    )
    .bind(id)
    .fetch_one(&db)
    .await
    .unwrap();
    assert!(cleared);
}
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn pending_stage_does_not_create_email_link_or_get_runtime_access(db: PgPool) {
    let (owner, actor) = create_owner(&db, "owner@example.com").await;
    let cipher = cipher();
    let store = PgYandexStore::new(db.clone(), cipher.clone()).for_start(
        actor.clone(),
        "https://app.rox.one/settings".into(),
        None,
    );
    let id = attempt(&store, owner).await;
    store
        .claim(id, owner, Utc::now().timestamp())
        .await
        .unwrap();
    let token = TokenWire {
        token_type: "bearer".into(),
        access_token: "synthetic-access".into(),
        refresh_token: "synthetic-refresh".into(),
        expires_in: 3600,
        scope: None,
    }
    .validate(Utc::now())
    .unwrap();
    let grant = VerifiedYandexGrant {
        owner,
        attempt_id: id,
        device_id: id,
        identity: YandexIdentity {
            subject: "provider-test".into(),
            email: "mailbox@example.com".into(),
        },
        tokens: token,
    };
    let completion = LinkCompletionToken::generate();
    let verification = Uuid::now_v7();
    store
        .stage_verified(
            &grant,
            &completion.digest(),
            verification,
            Utc::now() + chrono::Duration::minutes(10),
        )
        .await
        .unwrap();
    let exists: bool = sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM email_links WHERE id=$1)")
        .bind(id)
        .fetch_one(&db)
        .await
        .unwrap();
    assert!(!exists);
    assert!(store.claim_refresh(owner, id, 1, 1).await.is_err());
    assert!(
        store
            .pending_for_completion(id, owner, &actor, &LinkCompletionToken::generate())
            .await
            .is_err()
    );
    let pending = store
        .pending_for_completion(id, owner, &actor, &completion)
        .await
        .unwrap();
    assert_eq!(pending.link_id, id);
    assert_eq!(pending.verification_id, Some(verification));
    // Replay cancellation cannot destroy the already staged grant.
    store.cancel_attempt(id, owner).await.unwrap();
    assert!(
        store
            .pending_for_completion(id, owner, &actor, &completion)
            .await
            .is_ok()
    );
}
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn refresh_lease_fences_owner_and_both_mailbox_generations(db: PgPool) {
    let (owner, actor) = create_owner(&db, "owner@example.com").await;
    let (other, _) = create_owner(&db, "other@example.com").await;
    let cipher = cipher();
    let store = PgYandexStore::new(db.clone(), cipher.clone());
    let link = Uuid::now_v7();
    let id = Uuid::now_v7();
    let device = Uuid::now_v7();
    let identity = YandexIdentity {
        subject: "provider-test".into(),
        email: "mailbox@example.com".into(),
    };
    let sealed = cipher
        .seal(
            &YandexGrantBinding {
                owner,
                link,
                generation: 1,
                device_id: device,
                identity: &identity,
            },
            &SecretString::new("synthetic-refresh".into()),
        )
        .await
        .unwrap();
    sqlx::query(r#"INSERT INTO email_links(id,rox_id,fusionauth_user_id,email_address,provider,is_sync_active,sync_generation,grant_generation)
       VALUES($1,$2,$3,'mailbox@example.com','IMAP',true,1,1)"#)
       .bind(link).bind(&actor).bind(owner.to_string()).execute(&db).await.unwrap();
    sqlx::query(r#"INSERT INTO yandex_mail_oauth_grants(id,owner_uuid,owner_user_id,link_id,sync_generation,grant_generation,device_id,provider_subject,provider_email,status,sealed_refresh,verification_id)
       VALUES($1,$2,$3,$4,1,1,$5,$6,$7,'active',$8,$9)"#)
       .bind(id).bind(owner).bind(&actor).bind(link).bind(device).bind(&identity.subject).bind(&identity.email).bind(Json(sealed.clone())).bind(Uuid::now_v7()).execute(&db).await.unwrap();
    assert!(store.claim_refresh(other, link, 1, 1).await.is_err());
    assert!(store.claim_refresh(owner, link, 2, 1).await.is_err());
    assert!(store.claim_refresh(owner, link, 1, 2).await.is_err());
    let lease = store.claim_refresh(owner, link, 1, 1).await.unwrap();
    assert_eq!(lease.owner_user_id, actor);
    assert!(store.claim_refresh(owner, link, 1, 1).await.is_err());
    sqlx::query("UPDATE email_links SET sync_generation=2 WHERE id=$1")
        .bind(link)
        .execute(&db)
        .await
        .unwrap();
    assert!(store.commit_rotated(&lease, sealed).await.is_err());
    store.release_refresh(&lease, true).await.unwrap();
    let status: String =
        sqlx::query_scalar("SELECT status FROM yandex_mail_oauth_grants WHERE id=$1")
            .bind(id)
            .fetch_one(&db)
            .await
            .unwrap();
    assert_eq!(status, "reauth_required");
}
