//! PostgreSQL reservations and in-process engine calls for verified-address linking.

use email_core::inbox_entitlement::InboxConnectionFacts;
use email_core::mailbox::imap_connection::*;
use email_core::models::{SenderDisplayName, UserProvider};
use imap_engine_core::{
    inbound_ports::ImapAccounts,
    models::{Binding, ConnectRequest, Discovery, Verification, VerifyRequest},
};
use rox_user_id::user_id::RoxUserIdStr;
use rox_user_id::{
    cowlike::ArcCowStr,
    email::{Email, EmailStr},
};
use sqlx::PgPool;
use uuid::Uuid;

#[derive(Clone)]
pub struct PgImapConnections(pub PgPool);

pub(super) fn failure(error: sqlx::Error) -> ImapConnectionError {
    tracing::error!(error=?email_outbound::mailbox_pg::database_failure(&error),"IMAP connection persistence failed");
    ImapConnectionError::Unavailable
}

struct ExistingConnection<P = UserProvider> {
    id: Uuid,
    rox_id: String,
    email_address: String,
    provider: Option<P>,
    sync_generation: i64,
    grant_generation: i64,
    disconnect_requested_at: Option<chrono::DateTime<chrono::Utc>>,
    deleting_at: Option<chrono::DateTime<chrono::Utc>>,
}

type ExistingConnectionRow = ExistingConnection<String>;

impl ExistingConnectionRow {
    fn decode(self) -> ExistingConnection {
        ExistingConnection {
            id: self.id,
            rox_id: self.rox_id,
            email_address: self.email_address,
            provider: self.provider.and_then(|provider| provider.parse().ok()),
            sync_generation: self.sync_generation,
            grant_generation: self.grant_generation,
            disconnect_requested_at: self.disconnect_requested_at,
            deleting_at: self.deleting_at,
        }
    }
}

/// Only links the actor owns or can access count: another user's link at the
/// same address is invisible, so a typed address can neither squat nor probe.
/// Returns the address to bind: a reconnect's stored address, else the input.
fn validate_existing_connection(
    existing: Option<&ExistingConnection>,
    actor: &RoxUserIdStr<'_>,
    input: &ImapConnectRequest,
) -> Result<EmailStr<'static>, ImapConnectionError> {
    let Some(existing) = existing else {
        return match input.link_id {
            Some(_) => Err(ImapConnectionError::Changed),
            None => Ok(input.email_address.clone()),
        };
    };
    if existing.provider != Some(UserProvider::Imap) || existing.rox_id != actor.as_ref() {
        return Err(ImapConnectionError::ProviderConflict);
    }
    if existing.disconnect_requested_at.is_some()
        || existing.deleting_at.is_some()
        || input.link_id.is_some_and(|id| id != existing.id)
        || !existing
            .email_address
            .eq_ignore_ascii_case(input.email_address.0.as_ref())
    {
        return Err(ImapConnectionError::Changed);
    }
    EmailStr::try_from(existing.email_address.clone()).map_err(|_| ImapConnectionError::Unavailable)
}

/// A reconnect reads its link by id; a new connection reads the actor's own
/// or delegated links at the address, a conflicting provider first.
async fn existing_connection(
    connection: &mut sqlx::PgConnection,
    actor: &RoxUserIdStr<'_>,
    input: &ImapConnectRequest,
) -> Result<Option<ExistingConnection>, ImapConnectionError> {
    let row = match input.link_id {
        Some(link_id) => sqlx::query_as!(
            ExistingConnectionRow,
            r#"
            SELECT
                l.id,
                l.rox_id,
                l.email_address,
                l.provider::text AS provider,
                l.sync_generation,
                l.grant_generation,
                l.disconnect_requested_at,
                l.deleting_at
            FROM
                email_links l
            WHERE
                l.id = $1
                AND (l.rox_id = $2
                    OR EXISTS (
                        SELECT
                            1
                        FROM
                            rox_user_links u
                        WHERE
                            u.link_id = l.id
                            AND u.primary_rox_id = $2))
            FOR UPDATE OF l
            "#,
            link_id,
            actor.as_ref(),
        )
        .fetch_optional(&mut *connection)
        .await
        .map_err(failure)?,
        None => sqlx::query_as!(
            ExistingConnectionRow,
            r#"
            SELECT
                l.id,
                l.rox_id,
                l.email_address,
                l.provider::text AS provider,
                l.sync_generation,
                l.grant_generation,
                l.disconnect_requested_at,
                l.deleting_at
            FROM
                email_links l
            WHERE
                lower(l.email_address) = lower($1)
                AND (l.rox_id = $2
                    OR EXISTS (
                        SELECT
                            1
                        FROM
                            rox_user_links u
                        WHERE
                            u.link_id = l.id
                            AND u.primary_rox_id = $2))
            ORDER BY
                (l.provider = 'IMAP' AND l.rox_id = $2),
                l.created_at,
                l.id
            LIMIT 1
            FOR UPDATE OF l
            "#,
            input.email_address.0.as_ref(),
            actor.as_ref(),
        )
        .fetch_optional(&mut *connection)
        .await
        .map_err(failure)?,
    };
    Ok(row.map(ExistingConnectionRow::decode))
}

async fn check_new_connection_entitlement(
    connection: &mut sqlx::PgConnection,
    actor: &RoxUserIdStr<'_>,
) -> Result<(), ImapConnectionError> {
    // Count owned and delegated external inboxes once, using the actor index for each lane.
    let (professional, inbox_providers): (bool, Vec<String>) = sqlx::query_as(
        r#"
        SELECT
            EXISTS (
                SELECT 1
                FROM "RolesOnUsers" ru
                JOIN "RolesOnPermissions" rp ON rp."roleId" = ru."roleId"
                WHERE ru."userId" = $1
                    AND rp."permissionId" = 'read:professional_features'
            ) AS professional,
            ARRAY(
                SELECT l.provider::text
                FROM (
                    SELECT id FROM email_links WHERE rox_id = $1
                    UNION
                    SELECT link_id AS id FROM rox_user_links WHERE primary_rox_id = $1
                ) AS inboxes
                JOIN email_links l ON l.id = inboxes.id
            ) AS inbox_providers
        "#,
    )
    .bind(actor.as_ref())
    .fetch_one(connection)
    .await
    .map_err(failure)?;
    if (InboxConnectionFacts {
        professional,
        accessible_inboxes: email_core::inbox_entitlement::count_countable_provider_tags(
            inbox_providers.iter().map(String::as_str),
        ),
        reconnecting: false,
    })
    .permits_connection()
    {
        Ok(())
    } else {
        Err(ImapConnectionError::PaymentRequired)
    }
}

impl ImapConnectionRepository for PgImapConnections {
    async fn attempt(
        &self,
        actor: &RoxUserIdStr<'_>,
        request: Uuid,
    ) -> Result<Option<ImapConnectionAttempt>, ImapConnectionError> {
        let row = sqlx::query!(
            r#"
            SELECT
                id,
                user_id,
                credential_owner,
                email,
                link_id,
                verification_id,
                sync_generation,
                grant_generation,
                expected_generation,
                completed
            FROM
                email_imap_connection_attempts
            WHERE
                id = $1
                AND user_id = $2
            "#,
            request,
            actor.as_ref(),
        )
        .fetch_optional(&self.0)
        .await
        .map_err(failure)?;
        if row.as_ref().is_some_and(|row| row.completed) {
            let current = sqlx::query_scalar!(
                r#"
                SELECT
                    EXISTS (
                        SELECT
                            1
                        FROM
                            email_links l
                            JOIN email_imap_connection_attempts a ON a.link_id = l.id
                        WHERE
                            a.id = $1
                            AND l.rox_id = $2
                            AND l.is_sync_active
                            AND l.sync_generation = a.sync_generation
                            AND l.grant_generation = a.grant_generation) AS "current!"
                "#,
                request,
                actor.as_ref(),
            )
            .fetch_one(&self.0)
            .await
            .map_err(failure)?;
            if !current {
                return Err(ImapConnectionError::Changed);
            }
        }
        row.map(|row| {
            Ok(ImapConnectionAttempt {
                id: row.id,
                owner: RoxUserIdStr::try_from(row.user_id)
                    .map_err(|_| ImapConnectionError::Unavailable)?,
                credential_owner: row.credential_owner,
                email: EmailStr::try_from(row.email)
                    .map_err(|_| ImapConnectionError::Unavailable)?,
                verification_id: row.verification_id,
                binding: Binding {
                    link_id: row.link_id,
                    sync_generation: imap_engine_core::models::SyncGeneration::new(
                        row.sync_generation,
                    ),
                    grant_generation: imap_engine_core::models::GrantGeneration::new(
                        row.grant_generation,
                    ),
                },
                expected_generation: row.expected_generation,
                completed: row.completed,
            })
        })
        .transpose()
    }

    async fn preflight(
        &self,
        actor: &RoxUserIdStr<'_>,
        input: &ImapConnectRequest,
    ) -> Result<EmailStr<'static>, ImapConnectionError> {
        let mut tx = self.0.begin().await.map_err(failure)?;
        sqlx::query!(
            r#"
            SET LOCAL statement_timeout = '15s'
            "#,
        )
        .execute(&mut *tx)
        .await
        .map_err(failure)?;
        let existing = existing_connection(&mut tx, actor, input).await?;
        let email = validate_existing_connection(existing.as_ref(), actor, input)?;
        if existing.is_none() {
            check_new_connection_entitlement(&mut tx, actor).await?;
        }
        tx.commit().await.map_err(failure)?;
        Ok(email)
    }

    async fn reserve(
        &self,
        actor: &RoxUserIdStr<'_>,
        credential_owner: &str,
        input: &ImapConnectRequest,
        email: &EmailStr<'static>,
        verification: &Verification,
    ) -> Result<ImapConnectionAttempt, ImapConnectionError> {
        let mut tx = self.0.begin().await.map_err(failure)?;
        sqlx::query!(
            r#"
            SET LOCAL statement_timeout = '15s'
            "#,
        )
        .execute(&mut *tx)
        .await
        .map_err(failure)?;
        sqlx::query!(
            r#"
            SELECT
                1 AS locked
            FROM
                pg_advisory_xact_lock(hashtextextended($1, 0))
            "#,
            format!("inbox-entitlement:{actor}"),
        )
        .fetch_one(&mut *tx)
        .await
        .map_err(failure)?;
        // Gmail and Outlook initialization use this same address lock.
        sqlx::query!(
            r#"
            SELECT
                1 AS locked
            FROM
                pg_advisory_xact_lock(hashtextextended($1, 0))
            "#,
            email.0.as_ref().to_ascii_lowercase(),
        )
        .fetch_one(&mut *tx)
        .await
        .map_err(failure)?;
        let existing = existing_connection(&mut tx, actor, input).await?;
        // The verification was made for the preflight's address; a link
        // re-addressed since then cannot take it.
        if validate_existing_connection(existing.as_ref(), actor, input)?
            .0
            .as_ref()
            != email.0.as_ref()
        {
            return Err(ImapConnectionError::Changed);
        }
        if existing.is_none() {
            check_new_connection_entitlement(&mut tx, actor).await?;
        }
        let (link, expected, sync, grant) = match existing {
            Some(existing) => (
                existing.id,
                Some(existing.sync_generation),
                existing.sync_generation + 1,
                existing.grant_generation + 1,
            ),
            None => (rox_uuid::generate_uuid_v7(), None, 1, 1),
        };
        if expected.is_none() {
            // A provisional link is inactive and always has a durable attempt.
            // It is promoted by recovery if the caller loses the HTTP response.
            sqlx::query!(
                r#"
                INSERT INTO email_links (id, rox_id, fusionauth_user_id, email_address, provider, is_sync_active, sync_generation, grant_generation)
                    VALUES ($1, $2, $3, $4, 'IMAP', false, $5, $6)
                "#,
                link,
                actor.as_ref(),
                credential_owner,
                email.0.as_ref(),
                sync,
                grant,
            ).execute(&mut *tx).await.map_err(failure)?;
            sqlx::query!(
                r#"
                INSERT INTO email_settings (link_id)
                    VALUES ($1)
                ON CONFLICT (link_id)
                    DO NOTHING
                "#,
                link,
            )
            .execute(&mut *tx)
            .await
            .map_err(failure)?;
        }
        let pending = sqlx::query_scalar!(
            r#"
            SELECT
                id
            FROM
                email_imap_connection_attempts
            WHERE
                link_id = $1
                AND NOT completed
            "#,
            link,
        )
        .fetch_optional(&mut *tx)
        .await
        .map_err(failure)?;
        if pending.is_some_and(|id| id != input.request_id) {
            return Err(ImapConnectionError::Changed);
        }
        let inserted = sqlx::query!(
            r#"
            INSERT INTO email_imap_connection_attempts (id, user_id, credential_owner, email, link_id, verification_id, expected_generation, sync_generation, grant_generation, sender_name)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            ON CONFLICT (id)
                DO NOTHING
            "#,
            input.request_id,
            actor.as_ref(),
            credential_owner,
            email.0.as_ref(),
            link,
            verification.id,
            expected,
            sync,
            grant,
            input.display_name.as_ref().map(SenderDisplayName::as_str),
        ).execute(&mut *tx).await.map_err(failure)?;
        if inserted.rows_affected() == 0 {
            // The global request ID can belong to an unrelated reservation.
            // A provisional link created above must roll back with this one.
            tx.rollback().await.map_err(failure)?;
            return self
                .attempt(actor, input.request_id)
                .await?
                .filter(|attempt| attempt.binding.link_id == link)
                .ok_or(ImapConnectionError::Changed);
        }
        tx.commit().await.map_err(failure)?;
        self.attempt(actor, input.request_id)
            .await?
            .ok_or(ImapConnectionError::Changed)
    }

    async fn reserve_yandex(
        &self,
        actor: &RoxUserIdStr<'_>,
        credential_owner: &str,
        request: Uuid,
        completion: &email_core::inbox_link_completion::LinkCompletionToken,
    ) -> Result<ImapConnectionAttempt, ImapConnectionError> {
        use email_core::inbox_link_completion::LinkCompletionDigest;
        #[derive(sqlx::FromRow)]
        struct Candidate {
            id: Uuid,
            link_id: Uuid,
            provider_email: String,
            sync_generation: i64,
            grant_generation: i64,
            verification_id: Uuid,
            completion_digest: Vec<u8>,
            reconnect_link_id: Option<Uuid>,
        }
        let mut tx = self.0.begin().await.map_err(failure)?;
        sqlx::query("SET LOCAL statement_timeout = '15s'")
            .execute(&mut *tx)
            .await
            .map_err(failure)?;
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
            .bind(format!("inbox-entitlement:{actor}"))
            .execute(&mut *tx)
            .await
            .map_err(failure)?;
        // A lost completion response may replay only the same proven reservation.
        let receipt: Option<Option<Vec<u8>>> = sqlx::query_scalar(
            "SELECT yandex_completion_digest FROM email_imap_connection_attempts WHERE id=$1 AND user_id=$2 AND credential_owner=$3"
        ).bind(request).bind(actor.as_ref()).bind(credential_owner)
            .fetch_optional(&mut *tx).await.map_err(failure)?;
        if let Some(receipt) = receipt {
            if !receipt
                .as_deref()
                .and_then(LinkCompletionDigest::from_stored)
                .is_some_and(|d| d.proves(completion))
            {
                return Err(ImapConnectionError::Changed);
            }
            tx.commit().await.map_err(failure)?;
            return self
                .attempt(actor, request)
                .await?
                .ok_or(ImapConnectionError::Changed);
        }
        let email: String = sqlx::query_scalar(
            "SELECT provider_email FROM yandex_mail_oauth_grants WHERE id=$1 AND owner_user_id=$2 AND owner_uuid::text=$3 AND status='pending' AND expires_at>now()"
        ).bind(request).bind(actor.as_ref()).bind(credential_owner)
            .fetch_optional(&mut *tx).await.map_err(failure)?.ok_or(ImapConnectionError::Changed)?;
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))")
            .bind(email.to_ascii_lowercase())
            .execute(&mut *tx)
            .await
            .map_err(failure)?;
        let grant = sqlx::query_as::<_,Candidate>(r#"
            SELECT g.id,g.link_id,g.provider_email,g.sync_generation,g.grant_generation,g.verification_id,g.completion_digest,a.reconnect_link_id
            FROM yandex_mail_oauth_grants g
            JOIN yandex_mail_oauth_attempts a ON a.id=g.attempt_id AND a.id=g.id AND a.owner_uuid=g.owner_uuid AND a.owner_user_id=g.owner_user_id
                AND a.candidate_link_id=g.link_id AND a.candidate_sync_generation=g.sync_generation AND a.candidate_grant_generation=g.grant_generation
            JOIN "User" u ON u.id=g.owner_user_id AND u.rox_user_id=g.owner_uuid
            WHERE g.id=$1 AND g.owner_user_id=$2 AND g.owner_uuid::text=$3
                AND g.status='pending' AND g.expires_at>now() AND a.expires_at>now() AND a.claimed_at IS NOT NULL
                AND g.provider_email=$4 AND g.verification_id IS NOT NULL
            FOR UPDATE OF a,g
        "#).bind(request).bind(actor.as_ref()).bind(credential_owner).bind(&email)
            .fetch_optional(&mut *tx).await.map_err(failure)?.ok_or(ImapConnectionError::Changed)?;
        if !LinkCompletionDigest::from_stored(&grant.completion_digest)
            .is_some_and(|d| d.proves(completion))
        {
            return Err(ImapConnectionError::Changed);
        }
        let expected = if let Some(link) = grant.reconnect_link_id {
            let current: Option<(i64,i64)> = sqlx::query_as(r#"
                SELECT sync_generation,grant_generation FROM email_links
                WHERE id=$1 AND rox_id=$2 AND fusionauth_user_id=$3 AND provider='IMAP'
                    AND lower(email_address)=lower($4) AND disconnect_requested_at IS NULL AND deleting_at IS NULL
                FOR UPDATE
            "#).bind(link).bind(actor.as_ref()).bind(credential_owner).bind(&email)
                .fetch_optional(&mut *tx).await.map_err(failure)?;
            let (sync, generation) = current.ok_or(ImapConnectionError::Changed)?;
            if link != grant.link_id
                || sync.checked_add(1) != Some(grant.sync_generation)
                || generation.checked_add(1) != Some(grant.grant_generation)
            {
                return Err(ImapConnectionError::Changed);
            }
            Some(sync)
        } else {
            if grant.link_id != request || grant.sync_generation != 1 || grant.grant_generation != 1
            {
                return Err(ImapConnectionError::Changed);
            }
            check_new_connection_entitlement(&mut tx, actor).await?;
            let duplicate: bool=sqlx::query_scalar(r#"
                SELECT EXISTS(SELECT 1 FROM email_links l WHERE lower(l.email_address)=lower($2)
                   AND (l.rox_id=$1 OR EXISTS(SELECT 1 FROM rox_user_links a WHERE a.link_id=l.id AND a.primary_rox_id=$1)))
            "#).bind(actor.as_ref()).bind(&email).fetch_one(&mut *tx).await.map_err(failure)?;
            if duplicate {
                return Err(ImapConnectionError::ProviderConflict);
            }
            sqlx::query(r#"
                INSERT INTO email_links(id,rox_id,fusionauth_user_id,email_address,provider,is_sync_active,sync_generation,grant_generation)
                VALUES($1,$2,$3,$4,'IMAP',false,$5,$6)
            "#).bind(grant.link_id).bind(actor.as_ref()).bind(credential_owner).bind(&email)
                .bind(grant.sync_generation).bind(grant.grant_generation).execute(&mut *tx).await.map_err(failure)?;
            sqlx::query(
                "INSERT INTO email_settings(link_id) VALUES($1) ON CONFLICT(link_id) DO NOTHING",
            )
            .bind(grant.link_id)
            .execute(&mut *tx)
            .await
            .map_err(failure)?;
            None
        };
        let pending: bool=sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM email_imap_connection_attempts WHERE link_id=$1 AND NOT completed)")
            .bind(grant.link_id).fetch_one(&mut *tx).await.map_err(failure)?;
        if pending {
            return Err(ImapConnectionError::Changed);
        }
        let inserted=sqlx::query(r#"
            INSERT INTO email_imap_connection_attempts(id,user_id,credential_owner,email,link_id,verification_id,expected_generation,sync_generation,grant_generation,yandex_grant_id,yandex_completion_digest)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT(id) DO NOTHING
        "#).bind(request).bind(actor.as_ref()).bind(credential_owner).bind(&email).bind(grant.link_id)
            .bind(grant.verification_id).bind(expected).bind(grant.sync_generation).bind(grant.grant_generation)
            .bind(grant.id).bind(&grant.completion_digest).execute(&mut *tx).await.map_err(failure)?.rows_affected();
        if inserted != 1 {
            return Err(ImapConnectionError::Changed);
        }
        // The owner has now proved consent and durably reserved the exact
        // engine verification. Detach from the short-lived browser attempt
        // before any engine promotion, so generic expiry/discard cannot
        // remove credentials after an engine-side generation flip.
        let detached = sqlx::query(r#"
            UPDATE yandex_mail_oauth_grants SET status='reserved',attempt_id=NULL,completion_digest=NULL,expires_at=NULL,updated_at=now()
            WHERE id=$1 AND attempt_id=$1 AND owner_user_id=$2 AND owner_uuid::text=$3
                AND link_id=$4 AND sync_generation=$5 AND grant_generation=$6 AND verification_id=$7
                AND completion_digest=$8 AND status='pending' AND expires_at>now()
        "#).bind(grant.id).bind(actor.as_ref()).bind(credential_owner).bind(grant.link_id)
            .bind(grant.sync_generation).bind(grant.grant_generation).bind(grant.verification_id)
            .bind(&grant.completion_digest).execute(&mut *tx).await.map_err(failure)?.rows_affected();
        if detached != 1 {
            return Err(ImapConnectionError::Changed);
        }
        sqlx::query("DELETE FROM in_progress_user_link WHERE id=$1")
            .bind(grant.id)
            .execute(&mut *tx)
            .await
            .map_err(failure)?;
        tx.commit().await.map_err(failure)?;
        self.attempt(actor, request)
            .await?
            .ok_or(ImapConnectionError::Changed)
    }

    async fn is_yandex_attempt(
        &self,
        actor: &RoxUserIdStr<'_>,
        request: Uuid,
    ) -> Result<bool, ImapConnectionError> {
        sqlx::query_scalar("SELECT EXISTS(SELECT 1 FROM email_imap_connection_attempts WHERE id=$1 AND user_id=$2 AND yandex_grant_id IS NOT NULL)")
            .bind(request).bind(actor.as_ref()).fetch_one(&self.0).await.map_err(failure)
    }

    async fn lease(
        &self,
        attempt: &ImapConnectionAttempt,
    ) -> Result<ImapConnectionLease, ImapConnectionError> {
        recovery::lease(self, attempt).await
    }

    async fn claim_pending(&self) -> Result<Option<ImapConnectionLease>, ImapConnectionError> {
        recovery::claim_pending(self).await
    }

    async fn defer(
        &self,
        lease: &ImapConnectionLease,
        delay: chrono::Duration,
    ) -> Result<(), ImapConnectionError> {
        recovery::defer(self, lease, delay).await
    }

    #[tracing::instrument(skip_all, name = "email.imap.connection.activate", fields(
        mailbox.link_id = %lease.attempt.binding.link_id,
        sync.provider_retry_at = tracing::field::Empty,
    ))]
    async fn activate(&self, lease: &ImapConnectionLease) -> Result<Uuid, ImapConnectionError> {
        let attempt = &lease.attempt;
        let mut tx = self.0.begin().await.map_err(failure)?;
        sqlx::query!(
            r#"
            SET LOCAL statement_timeout = '15s'
            "#,
        )
        .execute(&mut *tx)
        .await
        .map_err(failure)?;
        sqlx::query!(
            r#"
            SELECT
                1 AS locked
            FROM
                pg_advisory_xact_lock(hashtextextended($1, 0))
            "#,
            attempt.email.0.as_ref().to_ascii_lowercase(),
        )
        .fetch_one(&mut *tx)
        .await
        .map_err(failure)?;
        let receipt = sqlx::query!(
            r#"
            SELECT
                completed
            FROM
                email_imap_connection_attempts
            WHERE
                id = $1
                AND user_id = $2
                AND link_id = $3
                AND (completed OR (lease_id = $4 AND lease_until > now()))
            FOR UPDATE
            "#,
            attempt.id,
            attempt.owner.as_ref(),
            attempt.binding.link_id,
            lease.nonce,
        )
        .fetch_optional(&mut *tx)
        .await
        .map_err(failure)?
        .ok_or(ImapConnectionError::Changed)?;
        if receipt.completed {
            return Ok(attempt.binding.link_id);
        }
        let current = sqlx::query!(
            r#"
            SELECT
                id,
                rox_id,
                email_address,
                provider::text AS provider,
                sync_generation
            FROM
                email_links
            WHERE
                id = $1
            FOR UPDATE
            "#,
            attempt.binding.link_id,
        )
        .fetch_optional(&mut *tx)
        .await
        .map_err(failure)?;
        let Some(current) = current else {
            return Err(ImapConnectionError::Changed);
        };
        let expected = attempt
            .expected_generation
            .unwrap_or(attempt.binding.sync_generation.get());
        let provider = current.provider.and_then(|provider| provider.parse().ok());
        if current.id != attempt.binding.link_id
            || current.rox_id != attempt.owner.as_ref()
            || !current
                .email_address
                .eq_ignore_ascii_case(attempt.email.0.as_ref())
            || provider != Some(UserProvider::Imap)
            || current.sync_generation != expected
        {
            return Err(ImapConnectionError::Changed);
        }
        // OAuth activation is in the same transaction as the live email link
        // and stream flip. The engine's verified reference may only become
        // usable when the exact sealed grant becomes active under this lease.
        let marker: Option<Uuid> = sqlx::query_scalar(
            "SELECT yandex_grant_id FROM email_imap_connection_attempts WHERE id=$1 AND user_id=$2",
        )
        .bind(attempt.id)
        .bind(attempt.owner.as_ref())
        .fetch_one(&mut *tx)
        .await
        .map_err(failure)?;
        if let Some(grant_id) = marker {
            let changed=sqlx::query(r#"
                UPDATE yandex_mail_oauth_grants g SET status='active',updated_at=now()
                FROM email_imap_connection_attempts r,"User" u,email_links l
                WHERE g.id=$1 AND g.id=r.yandex_grant_id AND g.id=r.id
                    AND g.owner_user_id=$2 AND g.owner_uuid::text=$3
                    AND g.link_id=$4 AND g.sync_generation=$5 AND g.grant_generation=$6 AND g.verification_id=$7
                    AND g.status='reserved' AND g.attempt_id IS NULL AND g.completion_digest IS NULL AND g.expires_at IS NULL
                    AND r.user_id=g.owner_user_id AND r.credential_owner=g.owner_uuid::text
                    AND r.link_id=g.link_id AND r.sync_generation=g.sync_generation AND r.grant_generation=g.grant_generation
                    AND r.verification_id=g.verification_id AND octet_length(r.yandex_completion_digest)=32
                    AND NOT r.completed AND r.lease_id=$9 AND r.lease_until>now()
                    AND u.rox_user_id=g.owner_uuid AND u.id=g.owner_user_id
                    AND l.id=g.link_id AND l.rox_id=g.owner_user_id AND l.fusionauth_user_id=g.owner_uuid::text
                    AND l.provider='IMAP' AND lower(l.email_address)=lower(g.provider_email)
                    AND l.disconnect_requested_at IS NULL AND l.deleting_at IS NULL
                    AND l.grant_generation=$8
            "#).bind(grant_id).bind(attempt.owner.as_ref()).bind(&attempt.credential_owner)
                .bind(attempt.binding.link_id).bind(attempt.binding.sync_generation.get()).bind(attempt.binding.grant_generation.get())
                .bind(attempt.verification_id).bind(if attempt.expected_generation.is_some() { attempt.binding.grant_generation.get()-1 } else { attempt.binding.grant_generation.get() })
                .bind(lease.nonce).execute(&mut *tx).await.map_err(failure)?.rows_affected();
            if changed != 1 {
                return Err(ImapConnectionError::Changed);
            }
        }
        // Password or OAuth replacement fences and erases older local grants.
        // Old tokens cannot be used after the email link generation advances.
        sqlx::query(r#"
            UPDATE yandex_mail_oauth_grants SET status='revoked',sealed_refresh=NULL,lease_id=NULL,lease_until=NULL,updated_at=now()
            WHERE link_id=$1 AND owner_user_id=$2 AND grant_generation<$3 AND status IN('active','reauth_required')
        "#).bind(attempt.binding.link_id).bind(attempt.owner.as_ref()).bind(attempt.binding.grant_generation.get())
            .execute(&mut *tx).await.map_err(failure)?;
        // A changed password does not cancel an already persisted provider wait.
        let provider_retry_at = sqlx::query_scalar!(
            r#"
            SELECT
                max(provider_retry_at)
            FROM
                email_sync_streams
            WHERE
                link_id = $1
                AND generation = $2
                AND provider = 'IMAP'
                AND provider_retry_at > now()
            "#,
            attempt.binding.link_id,
            expected,
        )
        .fetch_one(&mut *tx)
        .await
        .map_err(failure)?;
        if let Some(until) = provider_retry_at {
            tracing::Span::current().record("sync.provider_retry_at", until.timestamp_millis());
        }
        sqlx::query!(
            r#"
            UPDATE
                email_links
            SET
                is_sync_active = true,
                needs_reauth = false,
                sync_generation = $2,
                grant_generation = $3,
                last_sync_error_at = NULL,
                updated_at = now()
            WHERE
                id = $1
            "#,
            attempt.binding.link_id,
            attempt.binding.sync_generation.get(),
            attempt.binding.grant_generation.get(),
        )
        .execute(&mut *tx)
        .await
        .map_err(failure)?;
        // A name given while connecting replaces the saved one; none keeps it.
        sqlx::query!(
            r#"
            INSERT INTO email_imap_link_state (link_id, sender_name)
            SELECT
                link_id,
                sender_name
            FROM
                email_imap_connection_attempts
            WHERE
                id = $2
                AND link_id = $1
                AND sender_name IS NOT NULL
            ON CONFLICT (link_id)
                DO UPDATE SET
                    sender_name = EXCLUDED.sender_name
            "#,
            attempt.binding.link_id,
            attempt.id,
        )
        .execute(&mut *tx)
        .await
        .map_err(failure)?;
        // A reconnect starts with no reported mailbox issue or unreadable messages.
        sqlx::query!(
            r#"
            UPDATE
                email_imap_link_state
            SET
                mailbox_issue = NULL,
                unreadable_messages = 0
            WHERE
                link_id = $1
            "#,
            attempt.binding.link_id,
        )
        .execute(&mut *tx)
        .await
        .map_err(failure)?;
        email_outbound::mailbox_pg::parked_work_recovery::unpark_link_page(
            &mut tx,
            attempt.binding.link_id,
            64,
        )
        .await
        .map_err(failure)?;
        // Rebind unresolved intents. A command first reads live organization
        // under the new binding and confirms any target already at its desired state.
        sqlx::query!(
            r#"
            UPDATE
                email_mailbox_commands
            SET
                generation = $2,
                status = 'pending',
                lease_id = NULL,
                lease_until = NULL
            WHERE
                link_id = $1
                AND generation = $3
                AND status IN ('pending', 'running', 'confirming')
            "#,
            attempt.binding.link_id,
            attempt.binding.sync_generation.get(),
            attempt
                .expected_generation
                .unwrap_or(attempt.binding.sync_generation.get()),
        )
        .execute(&mut *tx)
        .await
        .map_err(failure)?;
        sqlx::query!(
            r#"
            UPDATE
                email_mailbox_drafts
            SET
                generation = $2,
                lease_id = NULL,
                lease_until = NULL
            WHERE
                link_id = $1
                AND state NOT IN ('sent', 'deleted')
            "#,
            attempt.binding.link_id,
            attempt.binding.sync_generation.get(),
        )
        .execute(&mut *tx)
        .await
        .map_err(failure)?;
        sqlx::query!(
            r#"
            INSERT INTO email_sync_streams (
                id, link_id, generation, kind, scope_id, provider_retry_at, next_run_at
            )
            VALUES ($1, $2, $3, 'folder_catalog', 'mail', $4, GREATEST(now(), $4))
            ON CONFLICT
                DO NOTHING
            "#,
            rox_uuid::generate_uuid_v7(),
            attempt.binding.link_id,
            attempt.binding.sync_generation.get(),
            provider_retry_at,
        )
        .execute(&mut *tx)
        .await
        .map_err(failure)?;
        sqlx::query!(
            r#"
            UPDATE
                email_imap_connection_attempts
            SET
                completed = true,
                lease_id = NULL,
                lease_until = NULL,
                updated_at = now()
            WHERE
                id = $1
            "#,
            attempt.id,
        )
        .execute(&mut *tx)
        .await
        .map_err(failure)?;
        tx.commit().await.map_err(failure)?;
        email_outbound::mailbox_pg::parked_work_recovery::resume_link(
            &self.0,
            attempt.binding.link_id,
        )
        .await;
        Ok(attempt.binding.link_id)
    }

    async fn abandon(&self, lease: &ImapConnectionLease) -> Result<(), ImapConnectionError> {
        let attempt = &lease.attempt;
        let mut tx = self.0.begin().await.map_err(failure)?;
        sqlx::query!(
            r#"
            SET LOCAL statement_timeout = '15s'
            "#,
        )
        .execute(&mut *tx)
        .await
        .map_err(failure)?;
        // Remove the fenced reservation first. A stale worker must never delete
        // the provisional link owned by a newer lease or a completed promotion.
        let removed = sqlx::query_scalar!(
            r#"
            WITH locked AS MATERIALIZED (
                SELECT id, completed, lease_id, lease_until
                FROM email_imap_connection_attempts
                WHERE id = $1 AND user_id = $2
                FOR UPDATE
            )
            DELETE FROM email_imap_connection_attempts a
            USING locked
            WHERE a.id = $1 AND a.id = locked.id
                AND NOT locked.completed
                AND locked.lease_id = $3
                AND locked.lease_until > now()
            RETURNING a.id
            "#,
            attempt.id,
            attempt.owner.as_ref(),
            lease.nonce,
        )
        .fetch_optional(&mut *tx)
        .await
        .map_err(failure)?;
        if removed.is_none() {
            return Err(ImapConnectionError::Changed);
        }
        // Only the exact failed durable reservation can lose its sealed grant.
        // Old active generations and every other owner's data are untouched.
        sqlx::query(r#"
            DELETE FROM yandex_mail_oauth_grants WHERE id=$1 AND owner_user_id=$2 AND owner_uuid::text=$3
              AND link_id=$4 AND verification_id=$5 AND sync_generation=$6 AND grant_generation=$7 AND status='reserved'
        "#).bind(attempt.id).bind(attempt.owner.as_ref()).bind(&attempt.credential_owner)
            .bind(attempt.binding.link_id).bind(attempt.verification_id)
            .bind(attempt.binding.sync_generation.get()).bind(attempt.binding.grant_generation.get())
            .execute(&mut *tx).await.map_err(failure)?;
        if attempt.expected_generation.is_none() {
            sqlx::query!(
                r#"
                DELETE FROM email_links
                WHERE id = $1
                    AND rox_id = $2
                    AND NOT is_sync_active
                    AND sync_generation = $3
                    AND disconnect_requested_at IS NULL
                "#,
                attempt.binding.link_id,
                attempt.owner.as_ref(),
                attempt.binding.sync_generation.get(),
            )
            .execute(&mut *tx)
            .await
            .map_err(failure)?;
        }
        tx.commit().await.map_err(failure)
    }

    async fn account_address(
        &self,
        actor: &RoxUserIdStr<'_>,
    ) -> Result<EmailStr<'static>, ImapConnectionError> {
        let address = rox_db_client::user::get::sign_in_address(&self.0, actor.as_ref())
            .await
            .map_err(failure)?;
        EmailStr::try_from(address).map_err(|_| {
            // The parse error echoes the address, so it stays out of the log.
            tracing::error!("the account's stored email is not an address");
            ImapConnectionError::Unavailable
        })
    }

    async fn owned_address_is_connected(
        &self,
        actor: &RoxUserIdStr<'_>,
        address: &EmailStr<'_>,
    ) -> Result<bool, ImapConnectionError> {
        sqlx::query_scalar!(
            r#"
            SELECT
                EXISTS (
                    SELECT
                        1
                    FROM
                        email_links l
                    WHERE
                        lower(email_address) = lower($2)
                        AND (l.rox_id = $1
                            OR EXISTS (
                                SELECT
                                    1
                                FROM
                                    rox_user_links u
                                WHERE
                                    u.link_id = l.id
                                    AND u.primary_rox_id = $1))) AS "connected!"
            "#,
            actor.as_ref(),
            address.0.as_ref(),
        )
        .fetch_one(&self.0)
        .await
        .map_err(failure)
    }
}
#[derive(Clone)]
pub struct ImapConnectionClient {
    pub(super) accounts: std::sync::Arc<dyn ImapAccounts>,
    hints: std::sync::Arc<dyn imap_engine_core::inbound_ports::ImapProviderHints>,
}
impl ImapConnectionClient {
    pub fn new(
        accounts: std::sync::Arc<dyn ImapAccounts>,
        hints: std::sync::Arc<dyn imap_engine_core::inbound_ports::ImapProviderHints>,
    ) -> Self {
        Self { accounts, hints }
    }
}
impl ImapConnectionGateway for ImapConnectionClient {
    async fn provider_hint(
        &self,
        email: &Email<ArcCowStr<'_>>,
    ) -> Result<Discovery, ImapConnectionError> {
        Ok(self.hints.lookup(email).await?)
    }
    async fn discover(
        &self,
        actor: &RoxUserIdStr<'_>,
        email: &Email<ArcCowStr<'_>>,
    ) -> Result<Discovery, ImapConnectionError> {
        Ok(self.accounts.discover(actor.as_ref(), email).await?)
    }
    async fn verify(&self, input: &VerifyRequest) -> Result<Verification, ImapConnectionError> {
        Ok(self.accounts.verify(input.clone()).await?)
    }
    async fn verify_yandex(
        &self,
        reference: imap_engine_core::oauth_credentials::OAuthGrantReference,
        access: &imap_engine_core::models::Secret,
        expires_at: chrono::DateTime<chrono::Utc>,
    ) -> Result<Verification, ImapConnectionError> {
        Ok(self
            .accounts
            .verify_oauth_grant(reference, access, expires_at)
            .await?)
    }
    async fn connect(
        &self,
        link: Uuid,
        input: &ConnectRequest,
    ) -> Result<Binding, ImapConnectionError> {
        Ok(self.accounts.connect(link, input.clone()).await?)
    }
}

#[derive(Clone)]
pub struct ImapEnrollment {
    pub flags: Option<feature_flags_outbound::FeatureFlagsClient>,
    pub policy: ImapEnrollmentPolicy,
}
impl ImapConnectionEnrollment for ImapEnrollment {
    async fn enabled(&self, actor: &RoxUserIdStr<'_>) -> bool {
        self.policy.enabled(self.flags.as_ref(), actor).await
    }
}

mod recovery;

#[cfg(test)]
mod test;
