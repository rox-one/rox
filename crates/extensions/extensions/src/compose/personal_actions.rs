//! Management storage for the owner-only bounded recipe pilot.
//! A profile row lock serializes quota, version and activation transitions.

use crate::domain::personal_action_lifecycle::{
    ActionContent, ActionVersion, ActionView, EditAction,
};
use crate::inbound::http::ports::{Caller, ErrorCode, PortError};
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

const COLUMNS: &str =
    "action_id, version, name, recipe, digest, activation_epoch, activated_at, expires_at";
const MAX_ACTIONS: i64 = 10;
const MAX_OWNER_VERSIONS: i64 = 200;

fn unavailable(_: sqlx::Error) -> PortError {
    ErrorCode::HostUnavailable.into()
}

async fn owner_tx(
    pool: &PgPool,
    caller: &Caller,
    profile: Uuid,
) -> Result<Transaction<'static, Postgres>, PortError> {
    let mut tx = pool.begin().await.map_err(unavailable)?;
    sqlx::query("SET LOCAL statement_timeout = '5s'")
        .execute(&mut *tx)
        .await
        .map_err(unavailable)?;
    // Owner-level lock bounds the quota across profiles. Profile lock prevents
    // deletion/ownership changes during writes and serializes every version transition.
    sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended('personal-actions:' || $1, 0))")
        .bind::<&str>(caller.user_id.as_ref())
        .execute(&mut *tx)
        .await
        .map_err(unavailable)?;
    let own = sqlx::query_scalar::<_, Uuid>("SELECT id FROM extension_profiles WHERE id = $1 AND user_id = $2 AND team_id IS NULL AND deleted_at IS NULL FOR UPDATE")
        .bind(profile).bind::<&str>(caller.user_id.as_ref()).fetch_optional(&mut *tx).await.map_err(unavailable)?;
    if own.is_none() {
        return Err(ErrorCode::NotFound.into());
    }
    Ok(tx)
}

pub(super) async fn list(
    pool: &PgPool,
    caller: &Caller,
    profile: Uuid,
) -> Result<Vec<ActionView>, PortError> {
    let mut tx = owner_tx(pool, caller, profile).await?;
    let rows = sqlx::query_as::<_, ActionView>(&format!("SELECT {COLUMNS} FROM extension_personal_actions WHERE profile_id = $1 AND owner_id = $2 AND retired_at IS NULL AND expires_at > now() ORDER BY action_id LIMIT 10"))
        .bind(profile).bind::<&str>(caller.user_id.as_ref()).fetch_all(&mut *tx).await.map_err(unavailable)?;
    tx.commit().await.map_err(unavailable)?;
    Ok(rows)
}

async fn quota(tx: &mut Transaction<'static, Postgres>, caller: &Caller) -> Result<(), PortError> {
    let count = sqlx::query_scalar::<_, i64>(
        "SELECT count(*) FROM extension_personal_actions WHERE owner_id = $1",
    )
    .bind::<&str>(caller.user_id.as_ref())
    .fetch_one(&mut **tx)
    .await
    .map_err(unavailable)?;
    if count >= MAX_OWNER_VERSIONS {
        return Err(ErrorCode::InvalidInput.into());
    }
    Ok(())
}

async fn insert(
    tx: &mut Transaction<'static, Postgres>,
    caller: &Caller,
    profile: Uuid,
    action: Uuid,
    version: i64,
    content: ActionContent,
    digest: String,
) -> Result<ActionView, PortError> {
    sqlx::query_as::<_, ActionView>(&format!("INSERT INTO extension_personal_actions (profile_id, owner_id, action_id, version, name, recipe, digest) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING {COLUMNS}"))
        .bind(profile).bind::<&str>(caller.user_id.as_ref()).bind(action).bind(version).bind(content.name).bind(content.recipe).bind(digest)
        .fetch_one(&mut **tx).await.map_err(unavailable)
}

pub(super) async fn create(
    pool: &PgPool,
    caller: &Caller,
    profile: Uuid,
    content: ActionContent,
) -> Result<ActionView, PortError> {
    let digest = content.digest().map_err(|_| ErrorCode::InvalidInput)?;
    let mut tx = owner_tx(pool, caller, profile).await?;
    quota(&mut tx, caller).await?;
    let count = sqlx::query_scalar::<_, i64>("SELECT count(*) FROM extension_personal_actions WHERE profile_id = $1 AND owner_id = $2 AND retired_at IS NULL AND expires_at > now()")
        .bind(profile).bind::<&str>(caller.user_id.as_ref()).fetch_one(&mut *tx).await.map_err(unavailable)?;
    if count >= MAX_ACTIONS {
        return Err(ErrorCode::InvalidInput.into());
    }
    let view = insert(&mut tx, caller, profile, Uuid::now_v7(), 1, content, digest).await?;
    tx.commit().await.map_err(unavailable)?;
    Ok(view)
}

fn valid(expected: &ActionVersion) -> bool {
    (1..=20).contains(&expected.version)
        && expected.activation_epoch >= 0
        && expected.digest.len() == 64
        && expected
            .digest
            .bytes()
            .all(|b| b.is_ascii_hexdigit() && !b.is_ascii_uppercase())
}

pub(super) async fn edit(
    pool: &PgPool,
    caller: &Caller,
    profile: Uuid,
    action: Uuid,
    body: EditAction,
) -> Result<ActionView, PortError> {
    let digest = body.content.digest().map_err(|_| ErrorCode::InvalidInput)?;
    let expected = body.expected;
    if !valid(&expected) || expected.version >= 20 {
        return Err(ErrorCode::InvalidInput.into());
    }
    let mut tx = owner_tx(pool, caller, profile).await?;
    quota(&mut tx, caller).await?;
    let changed = sqlx::query("UPDATE extension_personal_actions SET retired_at = now(), activated_at = NULL, activation_epoch = activation_epoch + 1 WHERE profile_id = $1 AND owner_id = $2 AND action_id = $3 AND version = $4 AND digest = $5 AND activation_epoch = $6 AND retired_at IS NULL AND expires_at > now()")
        .bind(profile).bind::<&str>(caller.user_id.as_ref()).bind(action).bind(expected.version).bind(expected.digest).bind(expected.activation_epoch)
        .execute(&mut *tx).await.map_err(unavailable)?;
    if changed.rows_affected() != 1 {
        return Err(ErrorCode::PlanStale.into());
    }
    let view = insert(
        &mut tx,
        caller,
        profile,
        action,
        expected.version + 1,
        body.content,
        digest,
    )
    .await?;
    tx.commit().await.map_err(unavailable)?;
    Ok(view)
}

pub(super) async fn set_active(
    pool: &PgPool,
    caller: &Caller,
    profile: Uuid,
    action: Uuid,
    expected: ActionVersion,
    active: bool,
) -> Result<ActionView, PortError> {
    if !valid(&expected) {
        return Err(ErrorCode::InvalidInput.into());
    }
    let mut tx = owner_tx(pool, caller, profile).await?;
    let view = sqlx::query_as::<_, ActionView>(&format!("UPDATE extension_personal_actions SET activated_at = CASE WHEN $7 THEN now() ELSE NULL END, activation_epoch = activation_epoch + 1 WHERE profile_id = $1 AND owner_id = $2 AND action_id = $3 AND version = $4 AND digest = $5 AND activation_epoch = $6 AND retired_at IS NULL AND expires_at > now() RETURNING {COLUMNS}"))
        .bind(profile).bind::<&str>(caller.user_id.as_ref()).bind(action).bind(expected.version).bind(expected.digest).bind(expected.activation_epoch).bind(active)
        .fetch_optional(&mut *tx).await.map_err(unavailable)?.ok_or(ErrorCode::PlanStale)?;
    tx.commit().await.map_err(unavailable)?;
    Ok(view)
}
