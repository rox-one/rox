//! The facts a session's evidence is made of, read where they already live.

use std::collections::BTreeMap;

use agent_changes_core::model::AttemptOutcome;
use agent_changes_core::ports::ChangesetRepo;
use agent_evidence_core::facts::{
    Access, ActionCount, Actions, Changes, CheckFact, Checks, SessionOwner, Setup,
    instructions_sha256,
};
use agent_evidence_core::ports::SessionFacts;
use agent_session_id::AgentSessionId;
use rox_uuid::Uuid;
use serde::Deserialize;
use sqlx::PgPool;

#[cfg(test)]
mod test;

/// Recorded actions read per session, latest first. The rest are cut.
const MAX_ACTIONS: i64 = 1000;

/// Invocations named per session, latest first.
const MAX_INVOCATIONS: usize = 100;

/// [`SessionFacts`] from the session row, the permissions it asked for, its
/// captured changes, the activity history and the stored state of its pull
/// request.
#[derive(Clone)]
pub struct PgSessionFacts<Changesets> {
    pool: PgPool,
    changesets: Changesets,
}

impl<Changesets> PgSessionFacts<Changesets> {
    /// Read through `pool` and `changesets`.
    #[must_use]
    pub fn new(pool: PgPool, changesets: Changesets) -> Self {
        Self { pool, changesets }
    }

    /// Whose access `session`, which is `owner`'s, can use and how often it was
    /// allowed or refused.
    async fn access(&self, session: AgentSessionId, owner: &str) -> Result<Access, sqlx::Error> {
        let mut transaction = self.pool.begin().await?;
        sqlx::query!("SET LOCAL statement_timeout = '5s'")
            .execute(&mut *transaction)
            .await?;
        // A personal bot's requests are kept in `bot_action_requests`. A call
        // waiting for one is also held as a tool approval of the `macro`
        // server, not counted again; those of connected apps are decisions of
        // their own. An approval given in another session shows only as the
        // action it allowed here. Its lookup is a scalar subquery because the
        // planner turns NOT EXISTS into a join of the two lists, which a
        // generic plan compares pair by pair.
        let count = sqlx::query!(
            r#"
            SELECT count(*) FILTER (WHERE answer = 'approved') AS "approved!",
                   count(*) FILTER (WHERE answer = 'denied') AS "denied!",
                   count(*) FILTER (WHERE answer = 'preapproved') AS "preapproved!"
            FROM (
                SELECT CASE status WHEN 'denied' THEN 'denied' ELSE 'approved' END AS answer
                FROM bot_action_requests
                WHERE agent_session_id = $1 AND status IN ('approved', 'executed', 'denied')
                UNION ALL
                SELECT CASE WHEN action.request_id IS NULL THEN 'preapproved' ELSE 'approved' END
                FROM bot_external_actions action
                WHERE action.agent_session_id = $1 AND action.outcome = 'executed'
                    AND (
                        SELECT request.agent_session_id FROM bot_action_requests request
                        WHERE request.id = action.request_id
                    ) IS DISTINCT FROM $1
                UNION ALL
                SELECT approval.status
                FROM agent_session_tool_approval approval
                WHERE approval.agent_session_id = $1 AND approval.status IN ('approved', 'denied')
                    AND (
                        approval.server_slug <> 'macro'
                        OR NOT EXISTS (
                            SELECT 1
                            FROM agent_session session
                            JOIN bots bot ON bot.id = session.bot_id
                            WHERE session.id = $1 AND bot.personal
                        )
                    )
            ) answers
            "#,
            session.as_uuid(),
        )
        .fetch_one(&mut *transaction)
        .await?;
        transaction.commit().await?;
        Ok(Access {
            session_owner: <&str>::from(SessionOwner::of(owner)).to_owned(),
            approved: count.approved,
            denied: count.denied,
            preapproved: count.preapproved,
        })
    }
}

/// The parts of a stored check run that are recorded. Its URL and times are
/// not.
#[derive(Deserialize)]
struct StoredCheck {
    name: String,
    status: String,
    conclusion: Option<String>,
}

impl<Changesets: ChangesetRepo> SessionFacts for PgSessionFacts<Changesets> {
    #[tracing::instrument(skip(self), err, fields(agent.session.id = %session))]
    async fn setup(&self, session: AgentSessionId) -> Result<Option<Setup>, rootcause::Report> {
        let row = sqlx::query!(
            r#"
            SELECT owner_id, bot_id, model, harness, sandbox_size, task_id, instructions
            FROM agent_session
            WHERE id = $1
            "#,
            session.as_uuid(),
        )
        .fetch_optional(&self.pool)
        .await
        .map_err(|error| rootcause::report!(error))?;
        let Some(row) = row else {
            return Ok(None);
        };
        let access = self
            .access(session, &row.owner_id)
            .await
            .map_err(|error| rootcause::report!(error))?;
        Ok(Some(Setup {
            agent_id: row.bot_id,
            model: row.model,
            harness: row.harness,
            compute: row.sandbox_size,
            task_id: row.task_id,
            instructions_sha256: row.instructions.as_deref().map(instructions_sha256),
            access: Some(access),
        }))
    }

    async fn changes(&self, session: AgentSessionId) -> Result<Option<Changes>, rootcause::Report> {
        let changes = self.changesets.get(session).await?;
        Ok(changes.changeset.as_ref().map(Changes::from))
    }

    async fn latest_result(
        &self,
        session: AgentSessionId,
    ) -> Result<Option<Uuid>, rootcause::Report> {
        let latest = self.changesets.get(session).await?;
        let captured = latest
            .attempt
            .is_some_and(|attempt| attempt.outcome == Some(AttemptOutcome::Captured));
        Ok(latest
            .changeset
            .filter(|_| captured)
            .map(|changeset| changeset.id.as_uuid()))
    }

    #[tracing::instrument(skip(self), err, fields(agent.session.id = %session))]
    async fn actions(&self, session: AgentSessionId) -> Result<Option<Actions>, rootcause::Report> {
        let mut rows = sqlx::query!(
            r#"
            SELECT agent_verb, action, entity_type, agent_correlation_id
            FROM activity_events
            WHERE agent_session_id = $1 AND action <> 'opened'
            ORDER BY occurred_at DESC, id DESC
            LIMIT $2
            "#,
            session.as_uuid(),
            MAX_ACTIONS + 1,
        )
        .fetch_all(&self.pool)
        .await
        .map_err(|error| rootcause::report!(error))?;
        if rows.is_empty() {
            return Ok(None);
        }
        let mut truncated = rows.len() as i64 > MAX_ACTIONS;
        rows.truncate(MAX_ACTIONS as usize);

        let mut counts = BTreeMap::new();
        let mut invocations: Vec<Uuid> = Vec::new();
        for row in rows {
            *counts
                .entry((row.agent_verb, row.action, row.entity_type))
                .or_insert(0) += 1;
            if let Some(id) = row.agent_correlation_id
                && !invocations.contains(&id)
            {
                if invocations.len() < MAX_INVOCATIONS {
                    invocations.push(id);
                } else {
                    truncated = true;
                }
            }
        }
        Ok(Some(Actions {
            counts: counts
                .into_iter()
                .map(|((verb, action, entity_type), count)| ActionCount {
                    verb,
                    action,
                    entity_type,
                    count,
                })
                .collect(),
            invocations,
            truncated,
        }))
    }

    #[tracing::instrument(skip(self), err, fields(agent.session.id = %session))]
    async fn checks(
        &self,
        session: AgentSessionId,
        repository: &str,
        head_sha: &str,
    ) -> Result<Option<Checks>, rootcause::Report> {
        // The session's link can move to another repository before that one's
        // result is captured, so its checks count only for `repository`. One
        // pull request is stored once per GitHub source that sees it; the copy
        // refreshed last is the current one.
        let stored = sqlx::query_scalar!(
            r#"
            SELECT pull_request.metadata -> 'checks' AS "checks!"
            FROM foreign_entity pull_request
            WHERE pull_request.foreign_entity_source = 'github_pull_request'
                AND lower(pull_request.foreign_entity_id) = (
                    SELECT lower(substring(session.pull_request_url FROM '^https://github\.com/([^/]+/[^/]+/pull/[0-9]+)'))
                    FROM agent_session session
                    WHERE session.id = $1
                        AND starts_with(lower(session.pull_request_url), lower($3) || '/pull/')
                )
                AND pull_request.metadata -> 'head' ->> 'sha' = $2
                AND jsonb_typeof(pull_request.metadata -> 'checks') = 'array'
            ORDER BY pull_request.updated_at DESC
            LIMIT 1
            "#,
            session.as_uuid(),
            head_sha,
            repository,
        )
        .fetch_optional(&self.pool)
        .await
        .map_err(|error| rootcause::report!(error))?;
        let Some(stored) = stored else {
            return Ok(None);
        };
        let stored: Vec<StoredCheck> = serde_json::from_value(stored)
            .map_err(|error| rootcause::report!("stored check runs: {error}"))?;
        let mut runs: Vec<CheckFact> = stored
            .into_iter()
            .map(|check| CheckFact {
                name: check.name,
                status: check.status,
                conclusion: check.conclusion,
            })
            .collect();
        // GitHub returns them in no fixed order; a new order is not news.
        runs.sort();
        Ok(Some(Checks {
            repository: repository.to_owned(),
            head_sha: head_sha.to_owned(),
            runs,
        }))
    }
}
