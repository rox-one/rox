//! Pure personal recipe tools bound to one current, human-prompted owner turn.
//! The caller composes this toolset inside GatedToolSet, never as an ungated tool.

use crate::domain::{
    personal_action::evaluate,
    personal_action_lifecycle::{ActionContent, ActionView},
};
use crate::inbound::agent_tools::{SessionToolScope, SessionToolScopes};
use ai_toolset::{
    RequestContext, RequestSchema, SearchableTool, ToolCallError, ToolCallFuture, ToolInfo, ToolSet,
};
use rox_user_id::user_id::RoxUserIdStr;
use serde_json::{Value, json};
use sqlx::PgPool;
use std::{
    collections::{BTreeMap, BTreeSet},
    io::{self, Write},
    sync::Arc,
};
use uuid::Uuid;

// The existing profile selection is authoritative. NULL means the default
// personal profile, never a team profile. An invalid selection fails closed.
// The current turn prompter is stored at dispatch, independently of opening
// provenance: Requested alone is not proof of human consent.
const ELIGIBLE: &str = r#"
FROM extension_personal_actions a
JOIN extension_profiles p ON p.id=a.profile_id AND p.user_id=a.owner_id
JOIN agent_session s ON s.id=$2 AND s.owner_id=a.owner_id
JOIN agent_session_source origin ON origin.id=s.source_id
WHERE a.owner_id=$1 AND s.turn_action_id=$3 AND s.bot_id=$4
  AND s.source='user' AND s.parent_session_id IS NULL
  AND s.thread_id IS NULL AND s.originating_message_id IS NULL
  AND s.turn_prompter_kind='user' AND s.turn_prompter=a.owner_id
  AND s.turn_prompter_client IS NOT NULL
  AND origin.kind='requested' AND origin.actor_user_id=a.owner_id
  AND origin.actor_bot_id IS NULL AND origin.acting_session_id IS NULL
  AND origin.on_behalf_of_user_id IS NULL
  AND p.team_id IS NULL AND p.deleted_at IS NULL
  AND p.id=COALESCE(
      (SELECT profile_id FROM extension_profile_selections WHERE user_id=a.owner_id),
      (SELECT id FROM extension_profiles WHERE user_id=a.owner_id AND is_default
       AND team_id IS NULL AND deleted_at IS NULL))
  AND NOT EXISTS (SELECT 1 FROM extension_safe_mode WHERE user_id=a.owner_id)
  AND a.retired_at IS NULL AND a.activated_at IS NOT NULL AND a.expires_at>now()
"#;
const COLUMNS: &str =
    "a.action_id,a.version,a.name,a.recipe,a.digest,a.activation_epoch,a.activated_at,a.expires_at";

/// Host-owned source for personal actions: a real session scope reader is
/// mandatory. The host supplies the direct first-party conversational bot id.
#[derive(Clone)]
pub struct PersonalActionSource {
    pool: PgPool,
    scopes: Arc<dyn SessionToolScopes>,
    direct_bot: Uuid,
}

#[derive(Clone)]
struct Registration {
    id: Uuid,
    version: i64,
    epoch: i64,
    digest: String,
    name: String,
}

fn name(id: Uuid) -> String {
    format!("ext__personal_action__r{}", id.simple())
}

fn schema() -> schemars::Schema {
    serde_json::from_value(json!({
        "type":"object","properties":{"input":{"type":"object"}},
        "required":["input"],"additionalProperties":false
    }))
    .expect("fixed personal action schema")
}

fn verified(row: &ActionView) -> bool {
    ActionContent {
        name: row.name.clone(),
        recipe: row.recipe.clone(),
    }
    .digest()
    .is_ok_and(|digest| digest == row.digest)
}

impl PersonalActionSource {
    /// Build a production source with the existing scope reader. Missing or
    /// restricted scopes always refuse; no fallback to all.
    pub fn new(pool: PgPool, scopes: Arc<dyn SessionToolScopes>, direct_bot: Uuid) -> Self {
        Self {
            pool,
            scopes,
            direct_bot,
        }
    }

    async fn all_scope(&self, session: Uuid) -> bool {
        matches!(self.scopes.scope(session).await, Ok(SessionToolScope::All))
    }

    /// List current registrations for exactly one server-issued action id.
    /// The host calls this only for an ordinary interactive conversation turn.
    pub async fn for_turn<Context: Send + Sync + 'static>(
        &self,
        inner: Arc<dyn ToolSet<Context> + Send + Sync>,
        owner: RoxUserIdStr<'static>,
        session: Uuid,
        turn: Uuid,
    ) -> Arc<dyn ToolSet<Context> + Send + Sync> {
        if !self.all_scope(session).await {
            return inner;
        }
        let rows = sqlx::query_as::<_, ActionView>(&format!(
            "SELECT {COLUMNS} {ELIGIBLE} ORDER BY a.action_id LIMIT 10"
        ))
        .bind::<&str>(owner.as_ref())
        .bind(session)
        .bind(turn)
        .bind(self.direct_bot)
        .fetch_all(&self.pool)
        .await;
        let Ok(rows) = rows else {
            return inner;
        };
        let occupied: BTreeSet<_> = inner
            .request_schemas()
            .unwrap_or_default()
            .into_iter()
            .map(|s| s.name)
            .chain(inner.searchable_catalog().into_iter().map(|s| s.name))
            .collect();
        let tools: BTreeMap<_, _> = rows
            .into_iter()
            .filter(verified)
            .filter_map(|row| {
                let tool_name = name(row.action_id);
                if occupied.contains(&tool_name) || inner.routing_description(&tool_name).is_some()
                {
                    return None;
                }
                Some((
                    tool_name,
                    Registration {
                        id: row.action_id,
                        version: row.version,
                        epoch: row.activation_epoch,
                        digest: row.digest,
                        name: row.name,
                    },
                ))
            })
            .collect();
        if tools.is_empty() {
            return inner;
        }
        Arc::new(PersonalActions {
            inner,
            source: self.clone(),
            owner,
            session,
            turn,
            tools,
        })
    }
}

struct PersonalActions<Context> {
    inner: Arc<dyn ToolSet<Context> + Send + Sync>,
    source: PersonalActionSource,
    owner: RoxUserIdStr<'static>,
    session: Uuid,
    turn: Uuid,
    tools: BTreeMap<String, Registration>,
}

fn refused() -> ToolCallError {
    ToolCallError {
        description: "Personal action is unavailable or its input was refused.".to_owned(),
        internal_error: io::Error::other("personal action refused").into(),
    }
}

// Limit serialized input before allocating it, including escaping.
struct Input(Vec<u8>);
impl Write for Input {
    fn write(&mut self, data: &[u8]) -> io::Result<usize> {
        if data.len() > 16384usize.saturating_sub(self.0.len()) {
            return Err(io::Error::other("input limit"));
        }
        self.0.extend_from_slice(data);
        Ok(data.len())
    }
    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

impl<Context: Send + Sync + 'static> PersonalActions<Context> {
    async fn execute(
        &self,
        request: RequestContext,
        reg: &Registration,
        args: &Value,
    ) -> Result<Value, ToolCallError> {
        // GatedToolSet resolves acting_as before dispatch; an alternate account
        // is not the owner even when it could otherwise call this native tool.
        if request.user_id != self.owner
            || request.cancel.is_cancelled()
            || !self.source.all_scope(self.session).await
        {
            return Err(refused());
        }
        let input = args
            .as_object()
            .filter(|o| o.len() == 1)
            .and_then(|o| o.get("input"))
            .filter(|v| v.is_object())
            .ok_or_else(refused)?;
        let mut bytes = Input(Vec::new());
        serde_json::to_writer(&mut bytes, input).map_err(|_| refused())?;
        let row = sqlx::query_as::<_,ActionView>(&format!("SELECT {COLUMNS} {ELIGIBLE} AND a.action_id=$5 AND a.version=$6 AND a.activation_epoch=$7 AND a.digest=$8"))
            .bind::<&str>(self.owner.as_ref()).bind(self.session).bind(self.turn).bind(self.source.direct_bot)
            .bind(reg.id).bind(reg.version).bind(reg.epoch).bind(&reg.digest)
            .fetch_optional(&self.source.pool).await.map_err(|_| refused())?.ok_or_else(refused)?;
        if request.cancel.is_cancelled() || !verified(&row) {
            return Err(refused());
        }
        // Authorization linearizes at the read; pure bounded evaluation has no
        // await, ambient inputs or external effects after the check.
        let result = evaluate(
            &row.recipe,
            std::str::from_utf8(&bytes.0).map_err(|_| refused())?,
        )
        .map_err(|_| refused());
        tracing::info!(action_id=%reg.id, version=reg.version, epoch=reg.epoch, success=result.is_ok(), "personal action evaluated");
        result
    }
}

impl<Context: Send + Sync + 'static> ToolSet<Context> for PersonalActions<Context> {
    fn dispatch_tool_call<'a>(
        &'a self,
        context: Context,
        request: RequestContext,
        tool_name: &'a str,
        args: &'a Value,
    ) -> ToolCallFuture<'a> {
        if let Some(reg) = self.tools.get(tool_name) {
            Box::pin(async move { Ok(self.execute(request, reg, args).await) })
        } else {
            self.inner
                .dispatch_tool_call(context, request, tool_name, args)
        }
    }
    fn request_schemas(&self) -> Option<Vec<RequestSchema>> {
        self.inner.request_schemas()
    }
    fn searchable_catalog(&self) -> Vec<SearchableTool> {
        let mut tools = self.inner.searchable_catalog();
        tools.extend(self.tools.iter().map(|(name,reg)| SearchableTool {
            name:name.clone(), description:format!("Apply the owner's saved pure JSON transformation: {}. Supply only explicit inputs.",reg.name), schema:schema()
        }));
        tools
    }
    fn searchable_toolset_names(&self) -> Vec<String> {
        let mut names = self.inner.searchable_toolset_names();
        names.push("Personal actions".to_owned());
        names
    }
    fn routing_description<'a>(&'a self, tool_name: &'a str) -> Option<ToolInfo> {
        self.tools
            .get(tool_name)
            .map(|reg| ToolInfo::ExternalTool {
                service_name: "Personal actions".to_owned(),
                tool_name: tool_name.to_owned(),
                display_name: Some(reg.name.clone()),
            })
            .or_else(|| self.inner.routing_description(tool_name))
    }
}
