use super::*;
use rox_db_migrator::ROX_DB_MIGRATIONS;
use rox_kms::FakeKms;
fn scope(owner: Uuid) -> IndependentConnectionScope {
    IndependentConnectionScope {
        owner,
        actor: "macro|owner@example.com".into(),
        connection: Uuid::now_v7(),
        generation: 1,
    }
}
fn discovery() -> super::super::icloud_caldav::DiscoveredAccount {
    use super::super::icloud_caldav::{DiscoveredAccount, ICloudEndpoint};
    let base = ICloudEndpoint::discovery();
    DiscoveredAccount {
        principal: base.resolve("/123/principal/").unwrap(),
        home: base.resolve("/123/calendars/").unwrap(),
        calendars: vec![],
    }
}
fn key() -> KmsKeyId {
    "alias/test-icloud-calendar".parse().unwrap()
}
#[tokio::test]
async fn sealed_app_password_only_opens_for_bound_owner_link_and_generation() {
    let s = scope(Uuid::now_v7());
    let cipher = ICloudCredentialCipher::new(FakeKms::new(), key());
    let password = SecretString::new("synthetic-app-password".into());
    let sealed = cipher.seal(&s, &password).await.unwrap();
    assert_eq!(
        cipher.open(&s, &sealed).await.unwrap().expose(),
        "synthetic-app-password"
    );
    for other in [
        IndependentConnectionScope {
            owner: Uuid::now_v7(),
            ..s.clone()
        },
        IndependentConnectionScope {
            connection: Uuid::now_v7(),
            ..s.clone()
        },
        s.next_generation().unwrap(),
    ] {
        assert!(cipher.open(&other, &sealed).await.is_err());
    }
}
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn owner_only_generation_fencing_and_disconnect_erase(db: PgPool) {
    let owner = Uuid::now_v7();
    let s = scope(owner);
    sqlx::query("INSERT INTO rox_user(id,username,email,stripe_customer_id) VALUES($1,$2,'owner@example.com',$3)")
 .bind(owner).bind(&s.actor).bind(owner.to_string()).execute(&db).await.unwrap();
    sqlx::query(r#"INSERT INTO "User"(id,email,rox_user_id) VALUES($1,'owner@example.com',$2)"#)
        .bind(&s.actor)
        .bind(owner)
        .execute(&db)
        .await
        .unwrap();
    let store = PgICloudConnections::new(db.clone(), FakeKms::new(), key());
    let secret = SecretString::new("synthetic-app-password".into());
    let discovered = discovery();
    let wrong = IndependentConnectionScope {
        actor: "macro|other@example.com".into(),
        ..s.clone()
    };
    assert!(
        store
            .create_verified(&wrong, "alice@example.com", &secret, &discovered)
            .await
            .is_err()
    );
    store
        .create_verified(&s, "alice@example.com", &secret, &discovered)
        .await
        .unwrap();
    assert!(
        store
            .create_verified(&s, "alice@example.com", &secret, &discovered)
            .await
            .is_err()
    );
    assert!(store.credentials(&wrong).await.is_err());
    assert!(
        store
            .list(owner, "macro|other@example.com")
            .await
            .unwrap()
            .is_empty()
    );
    assert_eq!(
        store.credentials(&s).await.unwrap().password().expose(),
        "synthetic-app-password"
    );
    assert!(
        store
            .reconnect_verified(&s, "other@example.com", &secret, &discovered)
            .await
            .is_err()
    );
    let mut different = discovery();
    different.principal = super::super::icloud_caldav::ICloudEndpoint::discovery()
        .resolve("/other/principal/")
        .unwrap();
    assert!(
        store
            .reconnect_verified(&s, "alice@example.com", &secret, &different)
            .await
            .is_err()
    );
    let next = store
        .reconnect_verified(
            &s,
            "alice@example.com",
            &SecretString::new("synthetic-new-password".into()),
            &discovered,
        )
        .await
        .unwrap();
    assert!(store.credentials(&s).await.is_err());
    assert_eq!(
        store.credentials(&next).await.unwrap().password().expose(),
        "synthetic-new-password"
    );
    let reauth = store.require_reauth(&next).await.unwrap();
    assert!(store.credentials(&next).await.is_err());
    assert!(store.credentials(&reauth).await.is_err());
    assert_eq!(
        store.list(owner, &s.actor).await.unwrap()[0].status,
        IndependentConnectionStatus::ReauthRequired
    );
    let disconnected = store.disconnect(&reauth).await.unwrap();
    assert!(store.credentials(&disconnected).await.is_err());
    let cleared: bool = sqlx::query_scalar(
        "SELECT sealed_app_password IS NULL FROM calendar_independent_connections WHERE id=$1",
    )
    .bind(s.connection)
    .fetch_one(&db)
    .await
    .unwrap();
    assert!(cleared);
}
