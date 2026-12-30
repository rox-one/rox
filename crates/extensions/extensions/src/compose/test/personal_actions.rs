use super::*;
use crate::compose::personal_actions;
use crate::domain::personal_action_lifecycle::{
    ActionContent, ActionVersion, ActionView, EditAction,
};
use crate::inbound::http::ports::ErrorCode;

fn content() -> ActionContent {
    ActionContent {
        name: "Select ID".into(),
        recipe: r#"{"version":"v1","fields":[{"name":"id","value":{"op":"copy","path":["id"]}}]}"#
            .into(),
    }
}
fn expected(v: &ActionView) -> ActionVersion {
    ActionVersion {
        version: v.version,
        digest: v.digest.clone(),
        activation_epoch: v.activation_epoch,
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn immutable_versions_exact_consent_owner_scope_and_revocation(pool: PgPool) {
    insert_user(&pool, ALICE, 51).await;
    insert_user(&pool, BOB, 52).await;
    let profile = Uuid::now_v7();
    sqlx::query("INSERT INTO extension_profiles (id,user_id,name) VALUES ($1,$2,'Personal')")
        .bind(profile)
        .bind(ALICE)
        .execute(&pool)
        .await
        .unwrap();
    let alice = HttpCaller {
        user_id: uid(ALICE),
    };
    let bob = HttpCaller { user_id: uid(BOB) };
    let created = personal_actions::create(&pool, &alice, profile, content())
        .await
        .unwrap();
    assert!(created.activated_at.is_none());
    assert_eq!(
        personal_actions::list(&pool, &bob, profile)
            .await
            .unwrap_err()
            .code,
        ErrorCode::NotFound
    );
    let id = created.action_id;
    let mut wrong = expected(&created);
    wrong.digest = "0".repeat(64);
    assert_eq!(
        personal_actions::set_active(&pool, &alice, profile, id, wrong, true)
            .await
            .unwrap_err()
            .code,
        ErrorCode::PlanStale
    );
    let (a, b) = tokio::join!(
        personal_actions::set_active(&pool, &alice, profile, id, expected(&created), true),
        personal_actions::set_active(&pool, &alice, profile, id, expected(&created), true)
    );
    let active = match (a, b) {
        (Ok(v), Err(e)) | (Err(e), Ok(v)) => {
            assert_eq!(e.code, ErrorCode::PlanStale);
            v
        }
        _ => panic!("exactly one activation succeeds"),
    };
    assert!(active.activated_at.is_some());
    let revoked =
        personal_actions::set_active(&pool, &alice, profile, id, expected(&active), false)
            .await
            .unwrap();
    assert!(revoked.activated_at.is_none());
    assert!(
        personal_actions::set_active(&pool, &alice, profile, id, expected(&active), true)
            .await
            .is_err()
    );
    let mut edited_content = content();
    edited_content.name = "New name".into();
    let edited = personal_actions::edit(
        &pool,
        &alice,
        profile,
        id,
        EditAction {
            expected: expected(&revoked),
            content: edited_content,
        },
    )
    .await
    .unwrap();
    assert_eq!(edited.version, 2);
    assert_ne!(edited.digest, created.digest);
    assert!(edited.activated_at.is_none());
    assert!(
        personal_actions::set_active(&pool, &alice, profile, id, expected(&revoked), true)
            .await
            .is_err()
    );
    let listed = personal_actions::list(&pool, &alice, profile)
        .await
        .unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].version, 2);
    let stored = sqlx::query_scalar::<_,String>("SELECT digest FROM extension_personal_actions WHERE profile_id=$1 AND action_id=$2 AND version=1")
        .bind(profile).bind(id).fetch_one(&pool).await.unwrap();
    assert_eq!(stored, created.digest);
}

struct AllScopes;
#[async_trait::async_trait]
impl crate::inbound::agent_tools::SessionToolScopes for AllScopes {
    async fn scope(
        &self,
        _: Uuid,
    ) -> Result<
        crate::inbound::agent_tools::SessionToolScope,
        crate::inbound::agent_tools::ports::ManagementError,
    > {
        Ok(crate::inbound::agent_tools::SessionToolScope::All)
    }
}
struct Empty;
impl ai_toolset::ToolSet<()> for Empty {
    fn dispatch_tool_call<'a>(
        &'a self,
        _: (),
        _: ai_toolset::RequestContext,
        name: &'a str,
        _: &'a serde_json::Value,
    ) -> ai_toolset::ToolCallFuture<'a> {
        Box::pin(async move { Err(ai_toolset::ToolSetError::NotFound(name.to_owned())) })
    }
    fn request_schemas(&self) -> Option<Vec<ai_toolset::RequestSchema>> {
        None
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn on_next_owner_turn_discover_invoke_and_refuse_stale(personal_pool: PgPool) {
    let pool = personal_pool;
    use crate::inbound::personal_action_tools::PersonalActionSource;
    insert_user(&pool, ALICE, 61).await;
    insert_user(&pool, BOB, 62).await;
    let profile = Uuid::now_v7();
    sqlx::query("INSERT INTO extension_profiles (id,user_id,name,is_default) VALUES ($1,$2,'Personal',true)")
        .bind(profile).bind(ALICE).execute(&pool).await.unwrap();
    let alice = HttpCaller {
        user_id: uid(ALICE),
    };
    let created = personal_actions::create(&pool, &alice, profile, content())
        .await
        .unwrap();
    let active = personal_actions::set_active(
        &pool,
        &alice,
        profile,
        created.action_id,
        expected(&created),
        true,
    )
    .await
    .unwrap();
    let origin = Uuid::now_v7();
    sqlx::query(
        "INSERT INTO agent_session_source (id,kind,actor_user_id) VALUES ($1,'requested',$2)",
    )
    .bind(origin)
    .bind(ALICE)
    .execute(&pool)
    .await
    .unwrap();
    let session = Uuid::now_v7();
    let turn = Uuid::now_v7();
    let direct_bot = Uuid::from_u128(0xa2a2);
    sqlx::query("INSERT INTO agent_session (id,owner_id,bot_id,model,harness,workspace,source,source_id,turn_action_id,turn_prompter_kind,turn_prompter,turn_prompter_client) VALUES ($1,$2,$3,'test','macrod','/workspace','user',$4,$5,'user',$2,$6)")
        .bind(session).bind(ALICE).bind(direct_bot).bind(origin).bind(turn).bind(Uuid::now_v7())
        .execute(&pool).await.unwrap();
    let source = PersonalActionSource::new(pool.clone(), Arc::new(AllScopes), direct_bot);
    let list = source
        .for_turn(Arc::new(Empty), uid(ALICE), session, turn)
        .await;
    let discovered = list.searchable_catalog();
    assert_eq!(discovered.len(), 1);
    let name = &discovered[0].name;
    let input = json!({"input":{"id":17}});
    let output = list
        .dispatch_tool_call(
            (),
            ai_toolset::RequestContext::new(uid(ALICE)),
            name,
            &input,
        )
        .await
        .unwrap()
        .unwrap();
    assert_eq!(output, json!({"id":17}));
    assert!(
        list.dispatch_tool_call((), ai_toolset::RequestContext::new(uid(BOB)), name, &input)
            .await
            .unwrap()
            .is_err()
    );
    let other = source
        .for_turn(Arc::new(Empty), uid(BOB), session, turn)
        .await;
    assert!(other.searchable_catalog().is_empty());
    sqlx::query("UPDATE agent_session SET turn_prompter_kind='program' WHERE id=$1")
        .bind(session)
        .execute(&pool)
        .await
        .unwrap();
    assert!(
        list.dispatch_tool_call(
            (),
            ai_toolset::RequestContext::new(uid(ALICE)),
            name,
            &input
        )
        .await
        .unwrap()
        .is_err()
    );
    assert!(
        source
            .for_turn(Arc::new(Empty), uid(ALICE), session, turn)
            .await
            .searchable_catalog()
            .is_empty()
    );
    sqlx::query("UPDATE agent_session SET turn_prompter_kind='user' WHERE id=$1")
        .bind(session)
        .execute(&pool)
        .await
        .unwrap();
    personal_actions::set_active(
        &pool,
        &alice,
        profile,
        active.action_id,
        expected(&active),
        false,
    )
    .await
    .unwrap();
    assert!(
        list.dispatch_tool_call(
            (),
            ai_toolset::RequestContext::new(uid(ALICE)),
            name,
            &input
        )
        .await
        .unwrap()
        .is_err()
    );
    assert!(
        source
            .for_turn(Arc::new(Empty), uid(ALICE), session, turn)
            .await
            .searchable_catalog()
            .is_empty()
    );
}
