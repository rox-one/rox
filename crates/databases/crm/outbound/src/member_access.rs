//! Uncached membership policy facts for CRM services.

#[cfg(test)]
mod test;

use std::collections::HashMap;

use crm_core::{companies_repo::CrmMemberAuthority, model::CrmError};
use rox_user_id::handle::MailboxHandle;
use sqlx::PgPool;
use uuid::Uuid;

#[tracing::instrument(name = "crm.member_access", skip_all, fields(team_id = %team_id), err)]
pub(super) async fn member_has_crm_access(
    pool: &PgPool,
    team_id: Uuid,
    user_id: &str,
) -> Result<bool, CrmError> {
    sqlx::query_scalar!(
        r#"SELECT EXISTS (
            SELECT 1 FROM team_user
            WHERE team_id = $1 AND user_id = $2
              AND (crm_access OR team_role <> 'member')
        ) AS "allowed!""#,
        team_id,
        user_id,
    )
    .fetch_one(pool)
    .await
    .map_err(|error| CrmError::StorageLayerError(error.into()))
}

/// The account ids behind lowercase `addresses`, sign-in or Rox ones, by address.
#[tracing::instrument(name = "crm.accounts_by_address", skip_all, fields(addresses = addresses.len()), err)]
pub(super) async fn accounts_by_address(
    pool: &PgPool,
    addresses: &[String],
) -> Result<HashMap<String, String>, CrmError> {
    let handles: Vec<String> = addresses
        .iter()
        .filter_map(|address| MailboxHandle::from_email_address(address))
        .map(MailboxHandle::into_string)
        .collect();
    let mut accounts = HashMap::new();
    if !handles.is_empty() {
        let rows = sqlx::query!(
            r#"
            SELECT h.normalized || '@rox.one' AS "address!", l.user_profile_id AS id
            FROM handles h
            JOIN account_user_links l ON l.account_id = h.account_id
            WHERE h.normalized = ANY($1)
              AND h.owner_kind = 'account'
              AND h.state = 'active'
            ORDER BY l.is_primary
            "#,
            &handles,
        )
        .fetch_all(pool)
        .await
        .map_err(|error| CrmError::StorageLayerError(error.into()))?;
        accounts.extend(rows.into_iter().map(|row| (row.address, row.id)));
    }
    // Account addresses are stored in lowercase under a unique index. The
    // account that signs in with an address comes before one shown by it.
    let rows = sqlx::query!(
        r#"SELECT id, email FROM "User" WHERE email = ANY($1)"#,
        addresses,
    )
    .fetch_all(pool)
    .await
    .map_err(|error| CrmError::StorageLayerError(error.into()))?;
    accounts.extend(rows.into_iter().map(|row| (row.email, row.id)));
    Ok(accounts)
}

/// How others are shown each account in `ids`, by id: its Rox address, or the
/// part of its sign-in address before the @ without one.
#[tracing::instrument(name = "crm.shown_people", skip_all, fields(people = ids.len()), err)]
pub(super) async fn shown_people(
    pool: &PgPool,
    ids: &[String],
) -> Result<HashMap<String, String>, CrmError> {
    let rows = sqlx::query!(
        r#"
        SELECT u.id, COALESCE(shown.address, split_part(u.email, '@', 1)) AS "shown!"
        FROM "User" u
        LEFT JOIN LATERAL (
            SELECT min(p.address) AS address
            FROM person_rox_addresses p
            WHERE p.user_profile_id = u.id
        ) shown ON TRUE
        WHERE u.id = ANY($1)
        "#,
        ids,
    )
    .fetch_all(pool)
    .await
    .map_err(|error| CrmError::StorageLayerError(error.into()))?;
    Ok(rows.into_iter().map(|row| (row.id, row.shown)).collect())
}

/// The user's current team, whether they may use its CRM, and their
/// visibility revision in one read; `None` when they are in no team. The
/// revision is the team's less the advances the user made, so only records
/// others hid move it, and it never decreases.
#[tracing::instrument(name = "crm.current_member_authority", skip_all, err)]
pub(super) async fn current_member_authority(
    pool: &PgPool,
    user_id: &str,
) -> Result<Option<CrmMemberAuthority>, CrmError> {
    sqlx::query!(
        r#"
        SELECT tu.team_id,
               (tu.crm_access OR tu.team_role <> 'member') AS "allowed!",
               GREATEST(
                   COALESCE(
                       (SELECT s.visibility_revision FROM team_crm_settings s WHERE s.team_id = tu.team_id),
                       0
                   ) - tu.crm_own_visibility_advances,
                   0
               ) AS "visibility_revision!"
        FROM team_user tu
        WHERE tu.user_id = $1
        "#,
        user_id,
    )
    .fetch_optional(pool)
    .await
    .map(|row| {
        row.map(|row| {
            CrmMemberAuthority::new(
                row.team_id,
                row.allowed,
                u64::try_from(row.visibility_revision).unwrap_or(0),
            )
        })
    })
    .map_err(|error| CrmError::StorageLayerError(error.into()))
}

/// The user's current team and whether they may use its CRM, in one read;
/// `None` when they are in no team.
#[tracing::instrument(name = "crm.current_member_access", skip_all, err)]
pub(super) async fn current_member_access(
    pool: &PgPool,
    user_id: &str,
) -> Result<Option<(Uuid, bool)>, CrmError> {
    Ok(current_member_authority(pool, user_id)
        .await?
        .map(|authority| (authority.team_id, authority.allowed)))
}
