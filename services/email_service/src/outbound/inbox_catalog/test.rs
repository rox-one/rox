use super::*;
use rox_db_migrator::ROX_DB_MIGRATIONS;

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn current_yandex_auth_mode_survives_reauth_but_not_password_replacement_or_other_owner(
    db: sqlx::PgPool,
) {
    let actor = RoxUserIdStr::try_from("macro|owner@example.com").unwrap();
    let owner = Uuid::now_v7();
    sqlx::query("INSERT INTO rox_user(id,username,email,stripe_customer_id) VALUES($1,$2,'owner@example.com',$3)")
        .bind(owner).bind(actor.as_ref()).bind(owner.to_string()).execute(&db).await.unwrap();
    sqlx::query(r#"INSERT INTO "User"(id,email,rox_user_id) VALUES($1,'owner@example.com',$2)"#)
        .bind(actor.as_ref())
        .bind(owner)
        .execute(&db)
        .await
        .unwrap();
    let oauth = Uuid::now_v7();
    let password = Uuid::now_v7();
    for (link, email) in [
        (oauth, "oauth@example.com"),
        (password, "password@example.com"),
    ] {
        sqlx::query("INSERT INTO email_links(id,rox_id,fusionauth_user_id,email_address,provider,is_sync_active,needs_reauth,sync_generation,grant_generation) VALUES($1,$2,$3,$4,'IMAP',true,true,3,2)")
            .bind(link).bind(actor.as_ref()).bind(owner.to_string()).bind(email).execute(&db).await.unwrap();
    }
    for (link, email, generation) in [
        (oauth, "oauth@example.com", 2_i64),
        (password, "password@example.com", 1_i64),
    ] {
        sqlx::query(r#"INSERT INTO yandex_mail_oauth_grants(id,owner_uuid,owner_user_id,link_id,sync_generation,grant_generation,device_id,provider_subject,provider_email,status,sealed_refresh,verification_id)
             VALUES($1,$2,$3,$4,3,$5,$6,'synthetic-subject',$7,'reauth_required','{}'::jsonb,$8)"#)
            .bind(Uuid::now_v7()).bind(owner).bind(actor.as_ref()).bind(link).bind(generation)
            .bind(Uuid::now_v7()).bind(email).bind(Uuid::now_v7()).execute(&db).await.unwrap();
    }
    let actual = yandex_oauth_links(&db, &actor, &[oauth, password])
        .await
        .unwrap();
    assert_eq!(actual, HashSet::from([oauth]));
    let other = RoxUserIdStr::try_from("macro|other@example.com").unwrap();
    assert!(
        yandex_oauth_links(&db, &other, &[oauth, password])
            .await
            .unwrap()
            .is_empty()
    );
}
