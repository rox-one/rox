use super::*;
use crate::compose::personal_actions;
use crate::domain::personal_action_lifecycle::{ActionContent, ActionVersion, ActionView, EditAction};
use crate::inbound::http::ports::ErrorCode;

fn content() -> ActionContent {
    ActionContent { name: "Select ID".into(), recipe: r#"{"version":"v1","fields":[{"name":"id","value":{"op":"copy","path":["id"]}}]}"#.into() }
}
fn expected(v: &ActionView) -> ActionVersion {
    ActionVersion { version: v.version, digest: v.digest.clone(), activation_epoch: v.activation_epoch }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn immutable_versions_exact_consent_owner_scope_and_revocation(pool: PgPool) {
    insert_user(&pool, ALICE, 51).await;
    insert_user(&pool, BOB, 52).await;
    let profile = Uuid::now_v7();
    sqlx::query("INSERT INTO extension_profiles (id,user_id,name) VALUES ($1,$2,'Personal')")
        .bind(profile).bind(ALICE).execute(&pool).await.unwrap();
    let alice = HttpCaller { user_id: uid(ALICE) };
    let bob = HttpCaller { user_id: uid(BOB) };
    let created = personal_actions::create(&pool,&alice,profile,content()).await.unwrap();
    assert!(created.activated_at.is_none());
    assert_eq!(personal_actions::list(&pool,&bob,profile).await.unwrap_err().code,ErrorCode::NotFound);
    let id = created.action_id;
    let mut wrong = expected(&created);
    wrong.digest = "0".repeat(64);
    assert_eq!(personal_actions::set_active(&pool,&alice,profile,id,wrong,true).await.unwrap_err().code,ErrorCode::PlanStale);
    let (a,b) = tokio::join!(
        personal_actions::set_active(&pool,&alice,profile,id,expected(&created),true),
        personal_actions::set_active(&pool,&alice,profile,id,expected(&created),true)
    );
    let active = match (a,b) {
        (Ok(v),Err(e)) | (Err(e),Ok(v)) => { assert_eq!(e.code,ErrorCode::PlanStale); v },
        _ => panic!("exactly one activation succeeds"),
    };
    assert!(active.activated_at.is_some());
    let revoked = personal_actions::set_active(&pool,&alice,profile,id,expected(&active),false).await.unwrap();
    assert!(revoked.activated_at.is_none());
    assert!(personal_actions::set_active(&pool,&alice,profile,id,expected(&active),true).await.is_err());
    let mut edited_content = content();
    edited_content.name = "New name".into();
    let edited = personal_actions::edit(&pool,&alice,profile,id,EditAction { expected: expected(&revoked), content: edited_content }).await.unwrap();
    assert_eq!(edited.version,2);
    assert_ne!(edited.digest,created.digest);
    assert!(edited.activated_at.is_none());
    assert!(personal_actions::set_active(&pool,&alice,profile,id,expected(&revoked),true).await.is_err());
    let listed = personal_actions::list(&pool,&alice,profile).await.unwrap();
    assert_eq!(listed.len(),1);
    assert_eq!(listed[0].version,2);
    let stored = sqlx::query_scalar::<_,String>("SELECT digest FROM extension_personal_actions WHERE profile_id=$1 AND action_id=$2 AND version=1")
        .bind(profile).bind(id).fetch_one(&pool).await.unwrap();
    assert_eq!(stored,created.digest);
}
