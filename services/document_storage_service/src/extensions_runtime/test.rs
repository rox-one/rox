use super::*;
use crate::extensions_broker_calls::{handle_broker_extension, register_session};
use crate::extensions_dispatcher::{ToolAccess, handle_extended_broker_call};
use crate::extensions_host_calls::{HostCallBackends, WorkspaceHostCalls};
use agent_session_core::extension_sessions::{
    ExtensionSessionError, ExtensionSessions, OpenExtensionSession,
};
use extensions::compose::BuiltinCatalog;
use extensions::domain::authority::capability::Scope;
use extensions::domain::authority::ports::CallerRights;
use extensions::outbound::caller_rights_pg::PgCallerRights;
use rox_db_migrator::ROX_DB_MIGRATIONS;

const PROFILE: Uuid = Uuid::from_u128(0xc1);
const INSTALL: Uuid = Uuid::from_u128(0xd1);
const MEMBER: &str = "macro|member@example.org";
const ADMIN: &str = "macro|admin@example.org";

async fn team_install(pool: &PgPool) {
    sqlx::raw_sql(
        r#"
        INSERT INTO rox_user (id, username, email, stripe_customer_id) VALUES
            ('00000000-0000-0000-0000-0000000000b1', 'member@example.org', 'member@example.org', 'cus_member'),
            ('00000000-0000-0000-0000-0000000000b2', 'admin@example.org', 'admin@example.org', 'cus_admin');
        INSERT INTO "User" (id, email, rox_user_id) VALUES
            ('macro|member@example.org', 'member@example.org', '00000000-0000-0000-0000-0000000000b1'),
            ('macro|admin@example.org', 'admin@example.org', '00000000-0000-0000-0000-0000000000b2');
        INSERT INTO team (id, name, owner_id)
            VALUES ('00000000-0000-0000-0000-0000000000a1', 'Team', 'macro|admin@example.org');
        INSERT INTO team_user (user_id, team_id, team_role) VALUES
            ('macro|member@example.org', '00000000-0000-0000-0000-0000000000a1', 'member'),
            ('macro|admin@example.org', '00000000-0000-0000-0000-0000000000a1', 'admin')
            ON CONFLICT DO NOTHING;
        INSERT INTO extension_profiles (id, team_id, name)
            VALUES ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'Team');
        INSERT INTO extension_installs (id, profile_id, package_id, state, enabled, active_version)
            VALUES ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c1', 'rox.agent-traces', 'installed', true, '0.1.0');
        "#,
    )
    .execute(pool)
    .await
    .unwrap();
}

async fn save(pool: &PgPool, user: &str, key: &str, value: Value) -> Result<(), RuntimeError> {
    save_install_setting(pool, PROFILE, INSTALL, user, key, &value).await
}

async fn settings(pool: &PgPool) -> Option<Value> {
    sqlx::query_scalar("SELECT settings FROM extension_install_settings WHERE install_id = $1")
        .bind(INSTALL)
        .fetch_optional(pool)
        .await
        .unwrap()
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn only_a_team_admin_changes_the_teams_settings(pool: PgPool) {
    team_install(&pool).await;
    let endpoint = json!("https://collector.example.org");

    let refused = save(&pool, MEMBER, "otlp-endpoint", endpoint.clone())
        .await
        .unwrap_err();
    assert_eq!(refused.status, StatusCode::FORBIDDEN);
    assert_eq!(settings(&pool).await, None);

    save(&pool, ADMIN, "otlp-endpoint", endpoint.clone())
        .await
        .unwrap();
    assert_eq!(
        settings(&pool).await,
        Some(json!({ "otlp-endpoint": endpoint }))
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn settings_saved_at_once_all_stay(pool: PgPool) {
    team_install(&pool).await;
    let saves = ["a", "b", "c", "d"].map(|key| save(&pool, ADMIN, key, Value::Null));
    for saved in futures::future::join_all(saves).await {
        saved.unwrap();
    }
    assert_eq!(
        settings(&pool).await,
        Some(json!({ "a": null, "b": null, "c": null, "d": null }))
    );
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn settings_over_the_size_limit_are_refused(pool: PgPool) {
    team_install(&pool).await;
    // Random text, which the column cannot compress under its limit.
    let large: String = (0..3000).map(|_| Uuid::new_v4().to_string()).collect();
    let refused = save(&pool, ADMIN, "note", json!(large)).await.unwrap_err();
    assert_eq!(refused.code, "quota_exceeded");
}

/// Everyone may do everything without the extension, so only the grant decides.
struct AnyRights;

#[async_trait::async_trait]
impl CallerRights for AnyRights {
    async fn holds(
        &self,
        _user: &RoxUserIdStr<'_>,
        _capability: Capability,
        _target: &Target,
    ) -> Result<bool, AuthorityError> {
        Ok(true)
    }
}

/// Records the posts it is asked for; no other call is expected.
#[derive(Default)]
struct Posts(std::sync::Mutex<Vec<(String, Uuid)>>);

#[async_trait::async_trait]
impl WorkspaceHostCalls for Posts {
    async fn read_document(
        &self,
        _user: &RoxUserIdStr<'static>,
        _document_id: &str,
    ) -> Result<Value, RuntimeError> {
        unimplemented!()
    }

    async fn write_document(
        &self,
        _user: &RoxUserIdStr<'static>,
        _document_id: &str,
        _expected_revision: &str,
        _markdown: &str,
    ) -> Result<Value, RuntimeError> {
        unimplemented!()
    }

    async fn set_task_status(
        &self,
        _user: &RoxUserIdStr<'static>,
        _task_id: &str,
        _status: StatusOption,
    ) -> Result<(), RuntimeError> {
        unimplemented!()
    }

    async fn post_message(
        &self,
        user: &RoxUserIdStr<'static>,
        _channel_id: Uuid,
        message_id: Uuid,
        _markdown: String,
    ) -> Result<(), RuntimeError> {
        self.0
            .lock()
            .unwrap()
            .push((user.as_ref().to_owned(), message_id));
        Ok(())
    }
}

/// Opens sessions as the harness does: the row and its owner's access, once per id.
struct Harness {
    pool: PgPool,
    refusal: Option<ExtensionSessionError>,
    asked: std::sync::Mutex<Vec<OpenExtensionSession>>,
}

impl Harness {
    fn new(pool: &PgPool) -> Self {
        Self {
            pool: pool.clone(),
            refusal: None,
            asked: std::sync::Mutex::default(),
        }
    }

    async fn insert(&self, command: &OpenExtensionSession) -> bool {
        let owner = command.user_id.as_ref();
        let mut tx = self.pool.begin().await.unwrap();
        let added = sqlx::query(
            "INSERT INTO agent_session
                 (id, owner_id, bot_id, model, harness, workspace, for_warming, task_id)
             VALUES ($1, $2, $3, 'test', 'in-memory', '', false, $4)
             ON CONFLICT (id) DO NOTHING",
        )
        .bind(command.session_id)
        .bind(owner)
        .bind(command.agent_id)
        .bind(&command.task_id)
        .execute(&mut *tx)
        .await
        .unwrap()
        .rows_affected();
        if added == 1 {
            register_session(&self.pool, &mut tx, command.session_id, owner)
                .await
                .unwrap();
        }
        tx.commit().await.unwrap();
        added == 1
    }
}

impl ExtensionSessions for Harness {
    fn open(
        &self,
        command: OpenExtensionSession,
    ) -> std::pin::Pin<Box<dyn Future<Output = Result<(), ExtensionSessionError>> + Send + '_>>
    {
        Box::pin(async move {
            self.asked.lock().unwrap().push(command.clone());
            // A session is there before its prompt is handed over, so an unknown outcome leaves one.
            if matches!(
                self.refusal,
                None | Some(ExtensionSessionError::OutcomeUnknown)
            ) {
                self.insert(&command).await;
            }
            self.refusal.map_or(Ok(()), Err)
        })
    }
}

fn backends(pool: &PgPool, posts: Arc<Posts>) -> HostCallBackends {
    HostCallBackends {
        workspace: posts,
        platform: Arc::new(Platform::postgres(
            pool.clone(),
            BuiltinCatalog::new(1, Vec::new()),
            Arc::new(AnyRights),
        )),
        recorder: ai_usage_outbound::composition::pg_recorder(pool.clone()),
        sessions: Arc::new(Harness::new(pool)),
        runs_forks: true,
    }
}

async fn grant(pool: &PgPool, user: &str, capability: &str, scope: Value) {
    sqlx::query(
        "INSERT INTO extension_grants
             (id, install_id, user_id, audience, capability, scope, validity, consent_id,
              granted_for_version, created_at)
         VALUES ($1, $2, $3, 'self', $4, $5, '{\"kind\":\"standing\"}', $6, '0.1.0', now())",
    )
    .bind(Uuid::now_v7())
    .bind(INSTALL)
    .bind(user)
    .bind(capability)
    .bind(scope)
    .bind(Uuid::now_v7())
    .execute(pool)
    .await
    .unwrap();
}

async fn session(pool: &PgPool, id: Uuid, name: &str, age_minutes: i32) {
    sqlx::query(
        "INSERT INTO agent_session
             (id, owner_id, bot_id, model, harness, workspace, name, for_warming, modified_at)
         VALUES ($1, $2, '00000000-0000-0000-0000-00000000b001', 'test', 'in-memory', '', $3, false,
                 now() - make_interval(mins => $4))",
    )
    .bind(id)
    .bind(MEMBER)
    .bind(name)
    .bind(age_minutes)
    .execute(pool)
    .await
    .unwrap();
}

async fn call(
    pool: &PgPool,
    backends: &HostCallBackends,
    user: &str,
    method: &str,
    request: Value,
) -> Result<Value, RuntimeError> {
    handle_extended_broker_call(
        pool,
        backends,
        PROFILE,
        "rox.agent-traces",
        INSTALL,
        user,
        method,
        &[request],
    )
    .await
    .map(Option::unwrap)
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn search_returns_only_the_sessions_the_grant_covers(pool: PgPool) {
    team_install(&pool).await;
    sqlx::query(
        "INSERT INTO bots (id, kind, name, handle, has_agent, owner_user_id)
         VALUES ('00000000-0000-0000-0000-00000000b001', 'owned', 'Bot', 'bot', true, $1)",
    )
    .bind(MEMBER)
    .execute(&pool)
    .await
    .unwrap();
    let (granted, other) = (Uuid::from_u128(0xe1), Uuid::from_u128(0xe2));
    grant(
        &pool,
        MEMBER,
        "sessions.read",
        json!({ "kind": "entities", "object": "agent-session", "ids": [granted.to_string()] }),
    )
    .await;
    let backends = backends(&pool, Arc::default());
    let found = async |pool: &PgPool| {
        call(
            pool,
            &backends,
            MEMBER,
            "sessions.search",
            json!({ "query": "budget" }),
        )
        .await
        .unwrap()["hits"]
            .as_array()
            .unwrap()
            .iter()
            .map(|hit| hit["sessionId"].as_str().unwrap().to_owned())
            .collect::<Vec<_>>()
    };

    // The newest session is the granted one, which once opened the search to all of them.
    session(&pool, granted, "budget draft", 0).await;
    session(&pool, other, "budget secret", 5).await;
    assert_eq!(found(&pool).await, [granted.to_string()]);

    // The newest session is another one, which once refused the whole search.
    sqlx::query("UPDATE agent_session SET modified_at = now() + interval '1 hour' WHERE id = $1")
        .bind(other)
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(found(&pool).await, [granted.to_string()]);

    // The agent tools read the same sessions, not all that the person can open.
    let access = ToolAccess {
        pool: pool.clone(),
        platform: backends.platform.clone(),
    };
    let read = async |session: Uuid| {
        access
            .require_session(PROFILE, MEMBER, "rox.agent-traces", session)
            .await
            .map_err(|err| err.code)
    };
    assert_eq!(read(granted).await, Ok(()));
    assert_eq!(read(other).await, Err("permission_denied"));

    // A revoked grant over the other session leaves it out, and does not fail the search.
    grant(
        &pool,
        MEMBER,
        "sessions.read",
        json!({ "kind": "entities", "object": "agent-session", "ids": [other.to_string()] }),
    )
    .await;
    sqlx::query(
        "UPDATE extension_grants SET revoked_at = now(), revoked_by = $1
         WHERE scope->'ids' @> to_jsonb($2::text)",
    )
    .bind(MEMBER)
    .bind(other.to_string())
    .execute(&pool)
    .await
    .unwrap();
    assert_eq!(read(other).await, Err("permission_revoked"));
    assert_eq!(found(&pool).await, [granted.to_string()]);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn two_people_start_a_session_with_the_same_key(pool: PgPool) {
    team_install(&pool).await;
    sqlx::query(
        "INSERT INTO bots (id, kind, name, handle, has_agent, team_id)
         VALUES ('00000000-0000-0000-0000-00000000b001', 'owned', 'Bot', 'bot', true, $1)",
    )
    .bind(Uuid::from_u128(0xa1))
    .execute(&pool)
    .await
    .unwrap();
    for user in [MEMBER, ADMIN] {
        grant(
            &pool,
            user,
            "sessions.start",
            json!({ "kind": "team", "id": "00000000-0000-0000-0000-0000000000a1" }),
        )
        .await;
    }
    let backends = backends(&pool, Arc::default());
    let start = async |user: &str| {
        let started = handle_broker_extension(
            &pool,
            &backends,
            PROFILE,
            "rox.agent-traces",
            INSTALL,
            user,
            "sessions.start",
            &[json!({
                "agentId": "00000000-0000-0000-0000-00000000b001",
                "idempotencyKey": "daily",
            })],
        )
        .await
        .unwrap()
        .unwrap();
        started["ref"]["id"].as_str().unwrap().to_owned()
    };
    let member = start(MEMBER).await;
    assert_ne!(start(ADMIN).await, member);
    assert_eq!(start(MEMBER).await, member);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn storage_never_shows_project_memory(pool: PgPool) {
    team_install(&pool).await;
    let package = "rox.agent-traces";
    let memory = format!("memory/{}/plan", Uuid::from_u128(0xf1));
    for key in [memory.as_str(), "report"] {
        sqlx::query(
            "INSERT INTO extension_shared_data (profile_id, package_id, key, value)
             VALUES ($1, $2, $3, '{\"content\":\"text\"}')",
        )
        .bind(PROFILE)
        .bind(package)
        .bind(key)
        .execute(&pool)
        .await
        .unwrap();
    }

    let keys = async |prefix: &str| {
        list_storage_keys(&pool, PROFILE, package, MEMBER, prefix, 200)
            .await
            .unwrap()
    };
    assert_eq!(keys("").await, ["report"]);
    assert!(keys("memory/").await.is_empty());
    let get = async |key: &str| {
        fetch_stored_value(&pool, PROFILE, package, MEMBER, key)
            .await
            .unwrap()
    };
    assert_eq!(get(&memory).await, None);
    assert!(get("report").await.is_some());

    // A person's own value under the same prefix is still theirs.
    upsert_user_data(
        &pool,
        PROFILE,
        package,
        MEMBER,
        &memory,
        &json!("mine"),
        None,
    )
    .await
    .unwrap();
    assert_eq!(get(&memory).await, Some((json!("mine"), 1)));
    assert_eq!(keys("memory/").await, [memory.clone()]);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_write_at_revision_zero_only_creates(pool: PgPool) {
    team_install(&pool).await;
    let package = "rox.agent-traces";
    let set = async |value: Value, if_revision: Option<i64>| {
        upsert_user_data(
            &pool,
            PROFILE,
            package,
            MEMBER,
            "record",
            &value,
            if_revision,
        )
        .await
        .map_err(|error| (error.status, error.code))
    };
    let conflict = Err((StatusCode::CONFLICT, "invalid_input"));

    assert_eq!(set(json!("early"), Some(1)).await, conflict);
    assert_eq!(set(json!("first"), Some(0)).await, Ok(1));
    assert_eq!(set(json!("second"), Some(0)).await, conflict);
    assert_eq!(
        fetch_stored_value(&pool, PROFILE, package, MEMBER, "record")
            .await
            .unwrap(),
        Some((json!("first"), 1))
    );
    assert_eq!(set(json!("changed"), Some(1)).await, Ok(2));
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn two_people_post_with_the_same_key(pool: PgPool) {
    team_install(&pool).await;
    grant(
        &pool,
        ADMIN,
        "messages.write",
        json!({ "kind": "team", "id": "00000000-0000-0000-0000-0000000000a1" }),
    )
    .await;
    let posts = Arc::new(Posts::default());
    let backends = backends(&pool, posts.clone());
    let post = async |user: &str| {
        let sent = call(
            &pool,
            &backends,
            user,
            "messages.post",
            json!({ "discussionId": Uuid::from_u128(0xc4), "markdown": "Done", "idempotencyKey": "daily" }),
        )
        .await
        .unwrap();
        Uuid::parse_str(sent["messageId"].as_str().unwrap()).unwrap()
    };

    let member = post(MEMBER).await;
    let admin = post(ADMIN).await;
    assert_ne!(member, admin);
    assert_eq!(post(MEMBER).await, member);
    assert_eq!(
        *posts.0.lock().unwrap(),
        [(MEMBER.to_owned(), member), (ADMIN.to_owned(), admin)]
    );
}

/// A catalog release names no real team, and its grant still has to open the person's sessions.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_catalog_grant_opens_the_persons_own_sessions_only(pool: PgPool) {
    team_install(&pool).await;
    sqlx::query(
        "INSERT INTO bots (id, kind, name, handle, has_agent, owner_user_id)
         VALUES ('00000000-0000-0000-0000-00000000b001', 'owned', 'Bot', 'bot', true, $1)",
    )
    .bind(MEMBER)
    .execute(&pool)
    .await
    .unwrap();
    let own = Uuid::from_u128(0xe1);
    session(&pool, own, "own session", 0).await;
    let scope = serde_json::to_value(Scope::INSTALLED_TEAM).unwrap();
    grant(&pool, MEMBER, "sessions.read", scope.clone()).await;
    grant(&pool, ADMIN, "sessions.read", scope).await;
    let access = ToolAccess {
        pool: pool.clone(),
        platform: Arc::new(Platform::postgres(
            pool.clone(),
            BuiltinCatalog::new(1, Vec::new()),
            Arc::new(PgCallerRights::new(pool.clone())),
        )),
    };
    let read = async |user: &str| {
        access
            .require_session(PROFILE, user, "rox.agent-traces", own)
            .await
            .map_err(|err| err.code)
    };

    assert_eq!(read(MEMBER).await, Ok(()));
    assert_eq!(read(ADMIN).await, Err("not_found"));

    sqlx::query("UPDATE extension_profiles SET team_id = NULL, user_id = $1, is_default = true")
        .bind(MEMBER)
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(read(MEMBER).await, Ok(()));
}

async fn owned_bot(pool: &PgPool) {
    sqlx::query(
        "INSERT INTO bots (id, kind, name, handle, has_agent, owner_user_id)
         VALUES ('00000000-0000-0000-0000-00000000b001', 'owned', 'Bot', 'bot', true, $1)",
    )
    .bind(MEMBER)
    .execute(pool)
    .await
    .unwrap();
}

async fn make_profile_personal(pool: &PgPool) {
    sqlx::query("UPDATE extension_profiles SET team_id = NULL, user_id = $1, is_default = true")
        .bind(MEMBER)
        .execute(pool)
        .await
        .unwrap();
}

/// Who holds a grant on the session, read the way the product opens it.
async fn grants(pool: &PgPool, session: &str) -> Vec<(String, String)> {
    sqlx::query_as(
        "SELECT ea.source_id, ea.access_level::text
         FROM entity_access ea JOIN entity e ON e.id = ea.entity_id
         WHERE ea.entity_id::text = $1 AND ea.entity_type = 'agent_session'
           AND e.entity_type = 'agent_session' AND e.owner_id = ea.source_id",
    )
    .bind(session)
    .fetch_all(pool)
    .await
    .unwrap()
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_started_or_forked_session_belongs_to_its_person(pool: PgPool) {
    team_install(&pool).await;
    owned_bot(&pool).await;
    for capability in ["sessions.start", "sessions.read"] {
        let scope = serde_json::to_value(Scope::INSTALLED_TEAM).unwrap();
        grant(&pool, MEMBER, capability, scope).await;
    }
    let backends = HostCallBackends {
        platform: Arc::new(Platform::postgres(
            pool.clone(),
            BuiltinCatalog::new(1, Vec::new()),
            Arc::new(PgCallerRights::new(pool.clone())),
        )),
        ..backends(&pool, Arc::default())
    };
    let ask = async |method: &str, request: Value| {
        handle_broker_extension(
            &pool,
            &backends,
            PROFILE,
            "rox.agent-traces",
            INSTALL,
            MEMBER,
            method,
            &[request],
        )
        .await
        .map(Option::unwrap)
        .map_err(|err| err.code)
    };
    let start_with = async |agent: &str, key: &str, team: Value| {
        ask(
            "sessions.start",
            json!({
                "agentId": agent,
                "idempotencyKey": key,
                "teamId": team,
            }),
        )
        .await
        .map(|started| started["ref"]["id"].as_str().unwrap().to_owned())
    };
    let start = async |key: &str, team: Value| {
        start_with("00000000-0000-0000-0000-00000000b001", key, team).await
    };
    let owner = [(MEMBER.to_owned(), "owner".to_owned())];

    let started = start("team", Value::Null).await.unwrap();
    assert_eq!(grants(&pool, &started).await, owner);

    // One started before sessions were registered is repaired by the same call.
    sqlx::raw_sql("DELETE FROM entity_access WHERE entity_type = 'agent_session'")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(start("team", Value::Null).await, Ok(started.clone()));
    assert_eq!(grants(&pool, &started).await, owner);

    let fork = ask(
        "sessions.fork",
        json!({ "sourceSessionId": started, "teamId": "00000000-0000-0000-0000-0000000000a1" }),
    )
    .await
    .unwrap();
    assert_eq!(
        grants(&pool, fork["sessionId"].as_str().unwrap()).await,
        owner
    );

    // Somebody else's own agent looks unknown, to a start and to a fork.
    assert!(start_with("coder", "built-in", Value::Null).await.is_ok());
    sqlx::query("UPDATE bots SET owner_user_id = $1")
        .bind(ADMIN)
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(start("private", Value::Null).await, Err("not_found"));
    let refused = ask(
        "sessions.fork",
        json!({ "sourceSessionId": started, "teamId": "00000000-0000-0000-0000-0000000000a1" }),
    );
    assert_eq!(refused.await, Err("not_found"));
    sqlx::query("UPDATE bots SET owner_user_id = NULL, team_id = $1")
        .bind(Uuid::from_u128(0xa1))
        .execute(&pool)
        .await
        .unwrap();

    // A personal profile has no team, and the session is the person's own there too.
    make_profile_personal(&pool).await;
    let personal = start("personal", Value::Null).await.unwrap();
    assert_eq!(grants(&pool, &personal).await, owner);
    assert_eq!(
        start("foreign", json!(Uuid::from_u128(0xa9))).await,
        Err("forbidden")
    );
    assert_eq!(start("broken", json!("mine")).await, Err("invalid_input"));
}

/// A package reports a forked session as work handed over, so none is made in vain.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn no_fork_is_created_while_nothing_runs_it(pool: PgPool) {
    team_install(&pool).await;
    owned_bot(&pool).await;
    let source = Uuid::from_u128(0xe1);
    session(&pool, source, "source", 0).await;
    for capability in ["sessions.start", "sessions.read"] {
        let scope = serde_json::to_value(Scope::INSTALLED_TEAM).unwrap();
        grant(&pool, MEMBER, capability, scope).await;
    }
    let backends = HostCallBackends {
        runs_forks: false,
        ..backends(&pool, Arc::default())
    };
    let refused = handle_broker_extension(
        &pool,
        &backends,
        PROFILE,
        "rox.agent-traces",
        INSTALL,
        MEMBER,
        "sessions.fork",
        &[json!({
            "sourceSessionId": source,
            "teamId": "00000000-0000-0000-0000-0000000000a1",
        })],
    )
    .await
    .unwrap_err();
    assert_eq!(
        (refused.status, refused.code),
        (StatusCode::CONFLICT, "capability_unavailable")
    );
    let sessions: Vec<Uuid> = sqlx::query_scalar("SELECT id FROM agent_session")
        .fetch_all(&pool)
        .await
        .unwrap();
    assert_eq!(sessions, [source]);
}

/// Start the member's agent through `harness`, always with the same key.
async fn start_through(
    pool: &PgPool,
    harness: Arc<Harness>,
    request: Value,
) -> Result<Value, RuntimeError> {
    let backends = HostCallBackends {
        sessions: harness,
        ..backends(pool, Arc::default())
    };
    let mut start = json!({
        "agentId": "00000000-0000-0000-0000-00000000b001",
        "idempotencyKey": "daily",
    });
    start
        .as_object_mut()
        .unwrap()
        .extend(request.as_object().unwrap().clone());
    handle_broker_extension(
        pool,
        &backends,
        PROFILE,
        "rox.agent-traces",
        INSTALL,
        MEMBER,
        "sessions.start",
        &[start],
    )
    .await
    .map(Option::unwrap)
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_start_hands_the_agent_its_prompt_and_task_once(pool: PgPool) {
    team_install(&pool).await;
    owned_bot(&pool).await;
    let scope = serde_json::to_value(Scope::INSTALLED_TEAM).unwrap();
    grant(&pool, MEMBER, "sessions.start", scope).await;
    let task = Uuid::from_u128(1).to_string();
    sqlx::query(
        r#"INSERT INTO "Document" (id, name, owner, "fileType") VALUES ($1, 'Plan', $2, 'md')"#,
    )
    .bind(&task)
    .bind(MEMBER)
    .execute(&pool)
    .await
    .unwrap();

    let harness = Arc::new(Harness::new(&pool));
    let request = json!({ "instructions": " Do the task ", "taskId": task });
    let first = start_through(&pool, harness.clone(), request.clone())
        .await
        .unwrap();
    assert_eq!(first["taskId"], json!(task));
    let again = start_through(&pool, harness.clone(), request)
        .await
        .unwrap();
    assert_eq!(again["ref"], first["ref"]);

    let asked = harness.asked.lock().unwrap();
    // The harness hears a repeat too, as the same start, and knows whether the prompt arrived.
    let [command, repeat] = asked.as_slice() else {
        panic!("each call reaches the harness: {asked:?}");
    };
    assert_eq!(repeat, command);
    let sessions: i64 = sqlx::query_scalar("SELECT count(*) FROM agent_session")
        .fetch_one(&pool)
        .await
        .unwrap();
    assert_eq!(sessions, 1);
    assert_eq!(json!(command.session_id), first["ref"]["id"]);
    assert_eq!(command.user_id.as_ref(), MEMBER);
    assert_eq!(command.agent_id, Uuid::from_u128(0xb001));
    assert_eq!(command.prompt.as_deref(), Some("Do the task"));
    assert_eq!(command.task_id.as_deref(), Some(task.as_str()));
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_start_the_harness_refuses_says_why(pool: PgPool) {
    team_install(&pool).await;
    owned_bot(&pool).await;
    let scope = serde_json::to_value(Scope::INSTALLED_TEAM).unwrap();
    grant(&pool, MEMBER, "sessions.start", scope).await;
    let refused = async |refusal: ExtensionSessionError| {
        let harness = Arc::new(Harness {
            refusal: Some(refusal),
            ..Harness::new(&pool)
        });
        start_through(&pool, harness, json!({}))
            .await
            .map(|started| started["ref"]["id"].as_str().unwrap().to_owned())
            .map_err(|error| (error.status.as_u16(), error.code))
    };
    for (refusal, answer) in [
        (ExtensionSessionError::AgentUnavailable, (404, "not_found")),
        (
            ExtensionSessionError::AllowanceExhausted,
            (429, "quota_exceeded"),
        ),
        (
            ExtensionSessionError::RuntimeUnavailable,
            (503, "host_unavailable"),
        ),
        (ExtensionSessionError::IdTaken, (409, "invalid_input")),
        (
            ExtensionSessionError::OutcomeUnknown,
            (503, "host_unavailable"),
        ),
        // The session of the call before is there, and still nobody was given the work.
        (
            ExtensionSessionError::RuntimeUnavailable,
            (503, "host_unavailable"),
        ),
    ] {
        assert_eq!(refused(refusal).await, Err(answer));
    }
}

#[test]
fn a_task_status_reads_in_the_words_an_update_takes() {
    let of = |option: Option<Uuid>, group: Option<&str>| {
        task_status_text(option.map(|id| id.to_string()).as_deref(), group)
    };
    let team_option = Some(Uuid::from_u128(0xabc));
    assert_eq!(of(None, None), "not started");
    assert_eq!(of(team_option, Some("backlog")), "backlog");
    assert_eq!(of(team_option, Some("unstarted")), "not started");
    assert_eq!(of(team_option, Some("started")), "in progress");
    assert_eq!(
        of(Some(StatusOption::IN_REVIEW_UUID), Some("started")),
        "in review"
    );
    assert_eq!(of(team_option, Some("completed")), "completed");
    assert_eq!(of(team_option, Some("canceled")), "canceled");
    for status in [
        "not started",
        "in progress",
        "in review",
        "completed",
        "canceled",
    ] {
        assert!(crate::extensions_host_calls::parse_task_status(status).is_some());
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_task_list_holds_the_tasks_a_person_can_open(pool: PgPool) {
    team_install(&pool).await;
    // Tasks are Markdown documents of the `task` subtype.
    let (own, shared, foreign, note, deleted) = (
        Uuid::from_u128(1),
        Uuid::from_u128(2),
        Uuid::from_u128(3),
        Uuid::from_u128(4),
        Uuid::from_u128(5),
    );
    for (id, owner, is_task, minutes) in [
        (own, MEMBER, true, 1),
        (shared, ADMIN, true, 2),
        (foreign, ADMIN, true, 3),
        (note, MEMBER, false, 4),
        (deleted, MEMBER, true, 5),
    ] {
        sqlx::query(
            r#"INSERT INTO "Document" (id, name, owner, "fileType", "updatedAt", "deletedAt")
               VALUES ($1, 'Plan', $2, 'md', now() - make_interval(mins => $3),
                       CASE WHEN $4 THEN now()::timestamp END)"#,
        )
        .bind(id.to_string())
        .bind(owner)
        .bind(minutes)
        .bind(id == deleted)
        .execute(&pool)
        .await
        .unwrap();
        if is_task {
            sqlx::query(
                "INSERT INTO document_sub_type (document_id, sub_type) VALUES ($1, 'task')",
            )
            .bind(id.to_string())
            .execute(&pool)
            .await
            .unwrap();
        }
    }
    // The person's own grant beside ownership must not list a task twice.
    for (id, source, kind, level) in [
        (own, MEMBER, "user", "owner"),
        (
            shared,
            "00000000-0000-0000-0000-0000000000a1",
            "team",
            "view",
        ),
        (foreign, ADMIN, "user", "owner"),
    ] {
        sqlx::query(
            r#"INSERT INTO entity_access (entity_id, entity_type, source_id, source_type, access_level)
               VALUES ($1, 'document', $2, $3::text::entity_access_source_type, $4::text::"AccessLevel")
               ON CONFLICT DO NOTHING"#,
        )
        .bind(id)
        .bind(source)
        .bind(kind)
        .bind(level)
        .execute(&pool)
        .await
        .unwrap();
    }

    let list = async |limit: i64| {
        load_visible_tasks_json(&pool, MEMBER, limit)
            .await
            .unwrap()
            .iter()
            .map(|task| task["ref"]["id"].as_str().unwrap().to_owned())
            .collect::<Vec<_>>()
    };
    assert_eq!(list(50).await, [own.to_string(), shared.to_string()]);
    assert_eq!(list(1).await, [own.to_string()]);

    // Both calls say how far the task is; one nobody gave a status has not been started.
    sqlx::query(
        "INSERT INTO entity_properties
             (id, entity_id, entity_type, property_definition_id, values, status_option_group)
         VALUES ($1, $2, 'TASK', $3,
                 jsonb_build_object('type', 'SelectOption', 'value', jsonb_build_array($4::text)),
                 'started')",
    )
    .bind(Uuid::now_v7())
    .bind(own.to_string())
    .bind(SystemPropertyKey::STATUS_UUID)
    .bind(StatusOption::IN_PROGRESS_UUID.to_string())
    .execute(&pool)
    .await
    .unwrap();
    let listed = load_visible_tasks_json(&pool, MEMBER, 50).await.unwrap();
    let statuses: Vec<_> = listed.iter().map(|task| &task["status"]).collect();
    assert_eq!(statuses, ["in progress", "not started"]);
    let one = load_task_snapshot_json(&pool, &own.to_string(), MEMBER)
        .await
        .unwrap();
    assert_eq!(one, listed[0]);
}

async fn usage(pool: &PgPool, session: Uuid, model: &str, input: i64, cache_read: i64) {
    sqlx::query(
        "INSERT INTO ai_usage
             (id, feature, user_id, model, input_tokens, output_tokens, cache_read_input_tokens,
              agent_session_id)
         VALUES ($1, 'agent', $2, $3, $4, 0, $5, $6)",
    )
    .bind(Uuid::now_v7())
    .bind(MEMBER)
    .bind(model)
    .bind(input)
    .bind(cache_read)
    .bind(session)
    .execute(pool)
    .await
    .unwrap();
}

/// The header and the agent tool once had a calculation of their own, without child sessions,
/// budget and discounts, and a stored report was never made again on a read.
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_cost_report_is_current_and_covers_the_child_sessions(pool: PgPool) {
    team_install(&pool).await;
    owned_bot(&pool).await;
    let (root, child) = (Uuid::from_u128(0xe1), Uuid::from_u128(0xe2));
    session(&pool, root, "root", 0).await;
    session(&pool, child, "child", 0).await;
    sqlx::raw_sql(
        "INSERT INTO agent_session_source
                 (id, kind, actor_bot_id, on_behalf_of_user_id, acting_session_id, root_user_id)
             VALUES ('00000000-0000-0000-0000-0000000000f1', 'dispatched',
                     '00000000-0000-0000-0000-00000000b001', 'macro|member@example.org',
                     '00000000-0000-0000-0000-0000000000e1', 'macro|member@example.org');
         UPDATE agent_session SET source_id = '00000000-0000-0000-0000-0000000000f1'
             WHERE id = '00000000-0000-0000-0000-0000000000e2';
         INSERT INTO ai_pricing (model, price_per_million_in, price_per_million_out, price_per_million_cache_read)
             VALUES ('priced', 10, 20, 4);
         INSERT INTO ai_pricing_discount (model, input_discount_percent, output_discount_percent)
             VALUES ('priced', 50, 0);
         UPDATE extension_installs SET package_id = 'rox.work-cost';
         INSERT INTO extension_install_settings (install_id, settings, schema_version, revision, user_id)
             VALUES ('00000000-0000-0000-0000-0000000000d1',
                     '{\"session-budget-usd\": 10, \"budget-includes-children\": true}', 1, 1,
                     'macro|admin@example.org');",
    )
    .execute(&pool)
    .await
    .unwrap();
    grant(
        &pool,
        MEMBER,
        "sessions.read",
        serde_json::to_value(Scope::INSTALLED_TEAM).unwrap(),
    )
    .await;
    let access = ToolAccess {
        pool: pool.clone(),
        platform: Arc::new(Platform::postgres(
            pool.clone(),
            BuiltinCatalog::new(1, Vec::new()),
            Arc::new(PgCallerRights::new(pool.clone())),
        )),
    };
    let read = async |user: &str| {
        current_work_cost_report(&access, PROFILE, INSTALL, user, root)
            .await
            .map_err(|err| err.status)
    };

    usage(&pool, root, "priced", 1_000_000, 500_000).await;
    usage(&pool, root, "rox-r1-max", 1_000_000, 0).await;
    let first = read(MEMBER).await.unwrap().unwrap();
    assert_eq!(first["sessionTotalUsd"], json!(6.0));
    assert_eq!(first["partial"], json!(false));
    assert_eq!(first["children"], json!([]));
    assert_eq!(first.get("calls"), None);

    usage(&pool, child, "priced", 200_000, 0).await;
    let second = read(MEMBER).await.unwrap().unwrap();
    assert_eq!(second["sessionTotalUsd"], json!(6.0));
    assert_eq!(second["familyTotalUsd"], json!(7.0));
    assert_eq!(second["children"][0]["sessionId"], json!(child));
    assert_eq!(second["budget"]["capUsd"], json!(10.0));

    // A long session keeps a short report, and its steps add up to its cost. Older calls name the session
    // only as their entity.
    sqlx::query(
        "INSERT INTO ai_usage
             (id, feature, user_id, model, input_tokens, output_tokens, entity, agent_session_id)
         SELECT gen_random_uuid(), 'agent', $1, 'priced', 200000, 0, $2,
                CASE WHEN call % 2 = 0 THEN $2 END
         FROM generate_series(1, 3000) AS call",
    )
    .bind(MEMBER)
    .bind(root)
    .execute(&pool)
    .await
    .unwrap();
    let long = read(MEMBER).await.unwrap().unwrap();
    assert_eq!(long["sessionTotalUsd"], json!(3006.0));
    let steps = long["steps"].as_array().unwrap();
    assert_eq!(steps.len(), 500);
    let sum: f64 = steps
        .iter()
        .filter_map(|step| step["costUsd"].as_f64())
        .sum();
    assert!((sum - 3006.0).abs() < 0.001, "{sum}");

    // A grant for this session alone does not open what its children cost.
    sqlx::query("DELETE FROM extension_grants")
        .execute(&pool)
        .await
        .unwrap();
    let only_root = Scope::Entities {
        object: ObjectKind::AgentSession,
        ids: [root.to_string()].into(),
    };
    grant(
        &pool,
        MEMBER,
        "sessions.read",
        serde_json::to_value(only_root).unwrap(),
    )
    .await;
    let alone = read(MEMBER).await.unwrap().unwrap();
    assert_eq!(alone["children"], json!([]));
    assert_eq!(alone["familyTotalUsd"], json!(3006.0));

    // Without a grant there is no report, and nobody else's session is found.
    assert_eq!(read(ADMIN).await, Err(StatusCode::NOT_FOUND));
    sqlx::query("DELETE FROM extension_grants")
        .execute(&pool)
        .await
        .unwrap();
    assert_eq!(read(MEMBER).await, Ok(None));
}
