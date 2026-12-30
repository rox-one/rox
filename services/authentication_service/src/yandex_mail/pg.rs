//! PostgreSQL durable mailbox OAuth attempts and grants.
//! Network and KMS calls run outside database transactions. A pending stage
//! is never active; access requires exact current link and owner generations.

use super::*;
use email_core::{
    inbox_entitlement::{InboxConnectionFacts, count_countable_provider_tags},
    inbox_link_completion::{LinkCompletionDigest, LinkCompletionToken},
};
use sqlx::{PgConnection, PgPool, types::Json};
use std::sync::Arc;

const REFRESH_LEASE_SECONDS: i64 = 180;

#[derive(Clone)]
struct StartContext {
    owner_user_id: String,
    return_uri: String,
    reconnect_link_id: Option<Uuid>,
}
#[derive(sqlx::FromRow)]
struct Reconnect {
    id: Uuid,
    email_address: String,
    sync_generation: i64,
    grant_generation: i64,
}
#[derive(sqlx::FromRow)]
struct PendingRow {
    id: Uuid,
    owner_uuid: Uuid,
    device_id: Uuid,
    expires_at: DateTime<Utc>,
    sealed_pkce: Json<SealedEnvelope>,
}
#[derive(Clone, sqlx::FromRow)]
pub struct AttemptInfo {
    pub id: Uuid,
    pub owner_uuid: Uuid,
    pub owner_user_id: String,
    pub device_id: Uuid,
    pub return_uri: String,
    pub candidate_link_id: Uuid,
    pub candidate_sync_generation: i64,
    pub candidate_grant_generation: i64,
    pub reconnect_link_id: Option<Uuid>,
    pub expected_email: Option<String>,
    pub expires_at: DateTime<Utc>,
}
#[derive(sqlx::FromRow)]
struct GrantRow {
    owner_uuid: Uuid,
    owner_user_id: String,
    link_id: Uuid,
    sync_generation: i64,
    grant_generation: i64,
    device_id: Uuid,
    provider_subject: String,
    provider_email: String,
    sealed_refresh: Json<SealedEnvelope>,
}
/// Exact staged candidate for future authenticated email activation.
#[derive(sqlx::FromRow)]
pub struct PendingActivation {
    pub id: Uuid,
    pub owner_uuid: Uuid,
    pub owner_user_id: String,
    pub link_id: Uuid,
    pub sync_generation: i64,
    pub grant_generation: i64,
    pub device_id: Uuid,
    pub provider_subject: String,
    pub provider_email: String,
    pub sealed_refresh: Json<SealedEnvelope>,
    pub verification_id: Option<Uuid>,
}

pub struct PgYandexStore<K> {
    db: PgPool,
    cipher: Arc<YandexGrantCipher<K>>,
    start: Option<StartContext>,
}
fn db_error(_: sqlx::Error) -> YandexMailError {
    YandexMailError::Unavailable
}

impl<K: Kms> PgYandexStore<K> {
    pub fn new(db: PgPool, cipher: Arc<YandexGrantCipher<K>>) -> Self {
        Self {
            db,
            cipher,
            start: None,
        }
    }
    /// Only a trusted host constructs this after authenticating the actor
    /// and checking the return URL and IMAP policy.
    pub fn for_start(
        &self,
        owner_user_id: String,
        return_uri: String,
        reconnect_link_id: Option<Uuid>,
    ) -> Self {
        Self {
            db: self.db.clone(),
            cipher: self.cipher.clone(),
            start: Some(StartContext {
                owner_user_id,
                return_uri,
                reconnect_link_id,
            }),
        }
    }
    /// Reuse an existing Yandex device ID when reconnecting its own mailbox.
    pub async fn reconnect_device(
        &self,
        owner: Uuid,
        actor: &str,
        link: Uuid,
    ) -> Result<Option<Uuid>, YandexMailError> {
        sqlx::query_scalar::<_, Option<Uuid>>(
            r#"
            SELECT g.device_id
            FROM email_links l JOIN "User" u ON u.id=l.rox_id
            LEFT JOIN yandex_mail_oauth_grants g ON g.link_id=l.id
              AND g.grant_generation=l.grant_generation AND g.owner_uuid=u.rox_user_id
              AND g.owner_user_id=u.id AND g.status IN ('active','reauth_required')
            WHERE l.id=$1 AND u.rox_user_id=$2 AND u.id=$3 AND l.provider='IMAP'
              AND l.disconnect_requested_at IS NULL AND l.deleting_at IS NULL
        "#,
        )
        .bind(link)
        .bind(owner)
        .bind(actor)
        .fetch_optional(&self.db)
        .await
        .map_err(db_error)?
        .ok_or(YandexMailError::OwnershipConflict)
    }
    pub async fn attempt_info(
        &self,
        attempt: Uuid,
        owner: Uuid,
    ) -> Result<AttemptInfo, YandexMailError> {
        sqlx::query_as::<_, AttemptInfo>(
            r#"
            SELECT a.id,a.owner_uuid,a.owner_user_id,a.device_id,a.return_uri,
              a.candidate_link_id,a.candidate_sync_generation,a.candidate_grant_generation,
              a.reconnect_link_id,a.expected_email,a.expires_at
            FROM yandex_mail_oauth_attempts a JOIN "User" u ON u.id=a.owner_user_id
            WHERE a.id=$1 AND a.owner_uuid=$2 AND u.rox_user_id=$2
        "#,
        )
        .bind(attempt)
        .bind(owner)
        .fetch_optional(&self.db)
        .await
        .map_err(db_error)?
        .ok_or(YandexMailError::InvalidAttempt)
    }
    /// Cancel only an unclaimed attempt. A duplicate/error callback must not
    /// delete a grant staged concurrently by the valid callback.
    pub async fn cancel_attempt(&self, attempt: Uuid, owner: Uuid) -> Result<(), YandexMailError> {
        sqlx::query(
            r#"
            DELETE FROM in_progress_user_link p USING yandex_mail_oauth_attempts a
            WHERE p.id=a.id AND a.id=$1 AND a.owner_uuid=$2 AND a.claimed_at IS NULL
        "#,
        )
        .bind(attempt)
        .bind(owner)
        .execute(&self.db)
        .await
        .map_err(db_error)?;
        Ok(())
    }
    /// Stage only; no email link or active grant is created.
    pub async fn stage_verified(
        &self,
        grant: &VerifiedYandexGrant,
        completion: &LinkCompletionDigest,
        verification_id: Uuid,
        verification_expires_at: DateTime<Utc>,
    ) -> Result<AttemptInfo, YandexMailError> {
        let info = self.attempt_info(grant.attempt_id, grant.owner).await?;
        if grant.device_id != info.device_id
            || info.expires_at <= Utc::now()
            || verification_expires_at <= Utc::now()
            || verification_id.is_nil()
        {
            return Err(YandexMailError::InvalidAttempt);
        }
        let binding = YandexGrantBinding {
            owner: info.owner_uuid,
            link: info.candidate_link_id,
            generation: info.candidate_grant_generation,
            device_id: info.device_id,
            identity: &grant.identity,
        };
        let sealed = self
            .cipher
            .seal(&binding, grant.tokens.refresh_token())
            .await?;
        let mut tx = self.db.begin().await.map_err(db_error)?;
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))")
            .bind(format!("inbox-entitlement:{}", info.owner_user_id))
            .execute(&mut *tx)
            .await
            .map_err(db_error)?;
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))")
            .bind(grant.identity.email.to_ascii_lowercase())
            .execute(&mut *tx)
            .await
            .map_err(db_error)?;
        let locked: Option<Uuid> = sqlx::query_scalar(
            r#"
            SELECT a.id FROM yandex_mail_oauth_attempts a
              JOIN "User" u ON u.id=a.owner_user_id AND u.rox_user_id=a.owner_uuid
              WHERE a.id=$1 AND a.owner_uuid=$2 AND a.claimed_at IS NOT NULL
              AND a.expires_at>now() FOR UPDATE OF a
        "#,
        )
        .bind(info.id)
        .bind(info.owner_uuid)
        .fetch_optional(&mut *tx)
        .await
        .map_err(db_error)?;
        if locked.is_none() {
            return Err(YandexMailError::InvalidAttempt);
        }
        if let Some(reconnect) = info.reconnect_link_id {
            let current =
                reconnect_snapshot(&mut tx, info.owner_uuid, &info.owner_user_id, reconnect)
                    .await?;
            if !current
                .email_address
                .eq_ignore_ascii_case(&grant.identity.email)
                || info.candidate_sync_generation
                    != current
                        .sync_generation
                        .checked_add(1)
                        .ok_or(YandexMailError::OwnershipConflict)?
                || info.candidate_grant_generation
                    != current
                        .grant_generation
                        .checked_add(1)
                        .ok_or(YandexMailError::OwnershipConflict)?
            {
                return Err(YandexMailError::OwnershipConflict);
            }
        } else {
            check_entitlement(&mut tx, &info.owner_user_id).await?;
            let duplicate: bool=sqlx::query_scalar(r#"
                SELECT EXISTS(SELECT 1 FROM email_links l WHERE lower(l.email_address)=lower($2)
                   AND (l.rox_id=$1 OR EXISTS(SELECT 1 FROM rox_user_links a WHERE a.link_id=l.id AND a.primary_rox_id=$1)))
            "#).bind(&info.owner_user_id).bind(&grant.identity.email).fetch_one(&mut *tx).await.map_err(db_error)?;
            if duplicate {
                return Err(YandexMailError::OwnershipConflict);
            }
        }
        let count = sqlx::query(r#"
            INSERT INTO yandex_mail_oauth_grants
            (id,attempt_id,owner_uuid,owner_user_id,link_id,sync_generation,grant_generation,
             device_id,provider_subject,provider_email,status,sealed_refresh,completion_digest,expires_at,verification_id)
            VALUES($1,$1,$2,$3,$4,$5,$6,$7,$8,$9,'pending',$10,$11,$12,$13)
            ON CONFLICT DO NOTHING
        "#).bind(info.id).bind(info.owner_uuid).bind(&info.owner_user_id)
            .bind(info.candidate_link_id).bind(info.candidate_sync_generation).bind(info.candidate_grant_generation)
            .bind(info.device_id).bind(&grant.identity.subject).bind(&grant.identity.email)
            .bind(Json(sealed)).bind(completion.as_bytes().as_slice()).bind(info.expires_at.min(verification_expires_at)).bind(verification_id)
            .execute(&mut *tx).await.map_err(db_error)?.rows_affected();
        if count != 1 {
            return Err(YandexMailError::OwnershipConflict);
        }
        tx.commit().await.map_err(db_error)?;
        Ok(info)
    }

    /// Future activation may fetch the exact pending grant only after
    /// authenticated owner completion; this does not return plaintext.
    pub async fn pending_for_completion(
        &self,
        attempt: Uuid,
        owner: Uuid,
        actor: &str,
        token: &LinkCompletionToken,
    ) -> Result<PendingActivation, YandexMailError> {
        #[derive(sqlx::FromRow)]
        struct Row {
            #[sqlx(flatten)]
            grant: PendingActivation,
            completion_digest: Vec<u8>,
        }
        let row=sqlx::query_as::<_,Row>(r#"
            SELECT g.id,g.owner_uuid,g.owner_user_id,g.link_id,g.sync_generation,g.grant_generation,
              g.device_id,g.provider_subject,g.provider_email,g.sealed_refresh,g.verification_id,g.completion_digest
            FROM yandex_mail_oauth_grants g JOIN "User" u ON u.id=g.owner_user_id AND u.rox_user_id=g.owner_uuid
            WHERE g.attempt_id=$1 AND g.owner_uuid=$2 AND g.owner_user_id=$3 AND g.status='pending' AND g.expires_at>now()
        "#).bind(attempt).bind(owner).bind(actor).fetch_optional(&self.db).await.map_err(db_error)?.ok_or(YandexMailError::InvalidAttempt)?;
        if !LinkCompletionDigest::from_stored(&row.completion_digest)
            .is_some_and(|digest| digest.proves(token))
        {
            return Err(YandexMailError::InvalidAttempt);
        }
        Ok(row.grant)
    }

    /// Bounded expiry cleanup. Active or reauth grants have no attempt FK.
    pub async fn collect_expired(&self, limit: i64) -> Result<u64, YandexMailError> {
        sqlx::query(r#"
            DELETE FROM in_progress_user_link WHERE id IN (
              SELECT p.id FROM in_progress_user_link p JOIN yandex_mail_oauth_attempts a ON p.id=a.id
              WHERE a.expires_at<=now() ORDER BY a.expires_at LIMIT $1 FOR UPDATE OF p SKIP LOCKED)
        "#).bind(limit.clamp(1,1000)).execute(&self.db).await.map(|r| r.rows_affected()).map_err(db_error)
    }
    /// Erase only a released grant whose exact link generation is no longer active.
    /// Disconnected/deleted/replaced links immediately fail refresh authorization.
    /// Erase their durable ciphertext in bounded cleanup rounds. No provider
    /// token is fetched or exposed while doing so.
    pub async fn erase_released(&self, limit: i64) -> Result<u64, YandexMailError> {
        sqlx::query(r#"
          WITH released AS (
            SELECT g.id FROM yandex_mail_oauth_grants g
            WHERE g.status IN('active','reauth_required') AND NOT EXISTS(
              SELECT 1 FROM email_links l WHERE l.id=g.link_id AND l.rox_id=g.owner_user_id
                AND l.fusionauth_user_id=g.owner_uuid::text AND l.provider='IMAP' AND l.grant_generation=g.grant_generation
                AND l.is_sync_active AND l.disconnect_requested_at IS NULL AND l.deleting_at IS NULL)
            LIMIT $1 FOR UPDATE OF g SKIP LOCKED
          )
          UPDATE yandex_mail_oauth_grants g SET status='revoked',sealed_refresh=NULL,lease_id=NULL,lease_until=NULL,updated_at=now()
          FROM released WHERE g.id=released.id
        "#).bind(limit).execute(&self.db).await.map_err(db_error).map(|result| result.rows_affected())
    }

    pub async fn revoke_released(
        &self,
        owner: Uuid,
        link: Uuid,
        generation: i64,
    ) -> Result<(), YandexMailError> {
        sqlx::query(r#"
            UPDATE yandex_mail_oauth_grants g SET status='revoked',sealed_refresh=NULL,lease_id=NULL,lease_until=NULL,updated_at=now()
            WHERE g.owner_uuid=$1 AND g.link_id=$2 AND g.grant_generation=$3 AND g.status IN ('active','reauth_required')
              AND NOT EXISTS(SELECT 1 FROM email_links l WHERE l.id=g.link_id AND l.rox_id=g.owner_user_id
                AND l.grant_generation=g.grant_generation AND l.is_sync_active
                AND l.disconnect_requested_at IS NULL AND l.deleting_at IS NULL)
        "#).bind(owner).bind(link).bind(generation).execute(&self.db).await.map_err(db_error)?;
        Ok(())
    }
}

async fn reconnect_snapshot(
    connection: &mut PgConnection,
    owner: Uuid,
    actor: &str,
    link: Uuid,
) -> Result<Reconnect, YandexMailError> {
    sqlx::query_as::<_, Reconnect>(
        r#"
        SELECT l.id,l.email_address,l.sync_generation,l.grant_generation
        FROM email_links l JOIN "User" u ON u.id=l.rox_id
        WHERE l.id=$1 AND u.rox_user_id=$2 AND u.id=$3 AND l.provider='IMAP'
          AND l.disconnect_requested_at IS NULL AND l.deleting_at IS NULL
    "#,
    )
    .bind(link)
    .bind(owner)
    .bind(actor)
    .fetch_optional(connection)
    .await
    .map_err(db_error)?
    .ok_or(YandexMailError::OwnershipConflict)
}
async fn check_entitlement(
    connection: &mut PgConnection,
    actor: &str,
) -> Result<(), YandexMailError> {
    let(professional,providers):(bool,Vec<String>)=sqlx::query_as(r#"
      SELECT EXISTS(SELECT 1 FROM "RolesOnUsers" ru JOIN "RolesOnPermissions" rp ON rp."roleId"=ru."roleId"
         WHERE ru."userId"=$1 AND rp."permissionId"='read:professional_features'),
      ARRAY(SELECT l.provider::text FROM
        (SELECT id FROM email_links WHERE rox_id=$1 UNION SELECT link_id FROM rox_user_links WHERE primary_rox_id=$1) a
        JOIN email_links l ON l.id=a.id)
    "#).bind(actor).fetch_one(connection).await.map_err(db_error)?;
    if (InboxConnectionFacts {
        professional,
        accessible_inboxes: count_countable_provider_tags(providers.iter().map(String::as_str)),
        reconnecting: false,
    })
    .permits_connection()
    {
        Ok(())
    } else {
        Err(YandexMailError::PaymentRequired)
    }
}

#[async_trait::async_trait]
impl<K: Kms + 'static> YandexPendingStore for PgYandexStore<K> {
    async fn insert(&self, pending: PendingYandexMail) -> Result<(), YandexMailError> {
        let ctx = self.start.as_ref().ok_or(YandexMailError::InvalidAttempt)?;
        let sealed = self.cipher.seal_pending(&pending).await?;
        let mut tx = self.db.begin().await.map_err(db_error)?;
        sqlx::query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))")
            .bind(pending.owner().to_string())
            .execute(&mut *tx)
            .await
            .map_err(db_error)?;
        let valid:bool=sqlx::query_scalar(r#"
            SELECT EXISTS(SELECT 1 FROM "User" WHERE rox_user_id=$1 AND id=$2 AND NOT COALESCE("isAgent",false))
        "#).bind(pending.owner()).bind(&ctx.owner_user_id).fetch_one(&mut *tx).await.map_err(db_error)?;
        if !valid {
            return Err(YandexMailError::OwnershipConflict);
        }
        // Release only abandoned Yandex attempts; the existing shared cap
        // sees our IMAP row, and legacy Gmail/Outlook handlers refuse IMAP.
        sqlx::query(r#"
            DELETE FROM in_progress_user_link WHERE id IN (
              SELECT p.id FROM in_progress_user_link p JOIN yandex_mail_oauth_attempts a ON p.id=a.id
              WHERE a.owner_uuid=$1 AND (a.claimed_at IS NULL OR a.expires_at<=now())
              FOR UPDATE OF p,a SKIP LOCKED)
        "#).bind(pending.owner()).execute(&mut *tx).await.map_err(db_error)?;
        let cap = rox_db_client::in_progress_user_link::PENDING_INBOX_LINK_CAP;
        let filling:Option<DateTime<Utc>> = sqlx::query_scalar(r#"
            SELECT (created_at AT TIME ZONE 'UTC') + interval '24 hours' FROM in_progress_user_link
            WHERE rox_user_id=$1 AND created_at>(now() AT TIME ZONE 'UTC')-interval '24 hours' AND refused_at IS NULL
            ORDER BY created_at DESC OFFSET $2 LIMIT 1
        "#).bind(pending.owner()).bind(cap-1).fetch_optional(&mut *tx).await.map_err(db_error)?;
        if let Some(retry_at) = filling {
            return Err(YandexMailError::TooManyAttempts { retry_at });
        }
        let (candidate_link, sync, generation, email) = if let Some(link) = ctx.reconnect_link_id {
            let l = reconnect_snapshot(&mut tx, pending.owner(), &ctx.owner_user_id, link).await?;
            (
                l.id,
                l.sync_generation
                    .checked_add(1)
                    .ok_or(YandexMailError::OwnershipConflict)?,
                l.grant_generation
                    .checked_add(1)
                    .ok_or(YandexMailError::OwnershipConflict)?,
                Some(l.email_address),
            )
        } else {
            check_entitlement(&mut tx, &ctx.owner_user_id).await?;
            (pending.attempt_id(), 1, 1, None)
        };
        sqlx::query(
            "INSERT INTO in_progress_user_link(id,rox_user_id,email_provider) VALUES($1,$2,'IMAP')",
        )
        .bind(pending.attempt_id())
        .bind(pending.owner())
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
        let expires_at = DateTime::<Utc>::from_timestamp(pending.expires_at(), 0)
            .ok_or(YandexMailError::InvalidAttempt)?;
        sqlx::query(r#"
            INSERT INTO yandex_mail_oauth_attempts
            (id,owner_uuid,owner_user_id,device_id,return_uri,candidate_link_id,
             candidate_sync_generation,candidate_grant_generation,reconnect_link_id,expected_email,expires_at,sealed_pkce)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
        "#).bind(pending.attempt_id()).bind(pending.owner()).bind(&ctx.owner_user_id).bind(pending.device_id())
            .bind(&ctx.return_uri).bind(candidate_link).bind(sync).bind(generation).bind(ctx.reconnect_link_id)
            .bind(email).bind(expires_at).bind(Json(sealed)).execute(&mut *tx).await.map_err(db_error)?;
        tx.commit().await.map_err(db_error)
    }
    async fn claim(
        &self,
        attempt: Uuid,
        owner: Uuid,
        now: i64,
    ) -> Result<PendingYandexMail, YandexMailError> {
        let mut tx = self.db.begin().await.map_err(db_error)?;
        let row=sqlx::query_as::<_,PendingRow>(r#"
            SELECT a.id,a.owner_uuid,a.device_id,a.expires_at,a.sealed_pkce
            FROM yandex_mail_oauth_attempts a JOIN "User" u ON u.id=a.owner_user_id AND u.rox_user_id=a.owner_uuid
            WHERE a.id=$1 AND a.owner_uuid=$2 AND a.claimed_at IS NULL AND a.expires_at>now()
              AND a.expires_at>to_timestamp($3) FOR UPDATE OF a
        "#).bind(attempt).bind(owner).bind(now as f64).fetch_optional(&mut *tx).await.map_err(db_error)?
            .ok_or(YandexMailError::InvalidAttempt)?;
        sqlx::query(
            "UPDATE yandex_mail_oauth_attempts SET claimed_at=now(),sealed_pkce=NULL WHERE id=$1",
        )
        .bind(attempt)
        .execute(&mut *tx)
        .await
        .map_err(db_error)?;
        tx.commit().await.map_err(db_error)?;
        self.cipher
            .open_pending(
                row.id,
                row.owner_uuid,
                row.expires_at.timestamp(),
                row.device_id,
                &row.sealed_pkce.0,
            )
            .await
    }
}

#[async_trait::async_trait]
impl<K: Kms + 'static> YandexGrantStore for PgYandexStore<K> {
    async fn claim_refresh(
        &self,
        owner: Uuid,
        link: Uuid,
        sync_generation: i64,
        generation: i64,
    ) -> Result<YandexRefreshLease, YandexMailError> {
        let lease_id = rox_uuid::generate_uuid_v7();
        let row=sqlx::query_as::<_,GrantRow>(r#"
          UPDATE yandex_mail_oauth_grants g SET lease_id=$5,lease_until=now()+make_interval(secs=>$6::double precision),updated_at=now()
          FROM email_links l, "User" u
          WHERE g.owner_uuid=$1 AND g.link_id=$2 AND g.sync_generation=$3 AND g.grant_generation=$4 AND g.status='active'
            AND (g.lease_id IS NULL OR g.lease_until<=now())
            AND u.rox_user_id=g.owner_uuid AND u.id=g.owner_user_id
            AND l.id=g.link_id AND l.rox_id=u.id AND l.provider='IMAP'
            AND l.fusionauth_user_id=g.owner_uuid::text AND lower(l.email_address)=lower(g.provider_email)
            AND l.sync_generation=$3 AND l.grant_generation=$4 AND l.is_sync_active
            AND l.disconnect_requested_at IS NULL AND l.deleting_at IS NULL AND NOT l.needs_reauth
          RETURNING g.owner_uuid,g.owner_user_id,g.link_id,g.sync_generation,g.grant_generation,
            g.device_id,g.provider_subject,g.provider_email,g.sealed_refresh
        "#).bind(owner).bind(link).bind(sync_generation).bind(generation).bind(lease_id).bind(REFRESH_LEASE_SECONDS as f64)
            .fetch_optional(&self.db).await.map_err(db_error)?.ok_or(YandexMailError::InvalidAttempt)?;
        Ok(YandexRefreshLease {
            lease_id,
            owner: row.owner_uuid,
            owner_user_id: row.owner_user_id,
            link: row.link_id,
            sync_generation: row.sync_generation,
            generation: row.grant_generation,
            device_id: row.device_id,
            identity: YandexIdentity {
                subject: row.provider_subject,
                email: row.provider_email,
            },
            sealed_refresh: row.sealed_refresh.0,
        })
    }
    async fn commit_rotated(
        &self,
        lease: &YandexRefreshLease,
        sealed: SealedEnvelope,
    ) -> Result<(), YandexMailError> {
        let count=sqlx::query(r#"
          UPDATE yandex_mail_oauth_grants g SET sealed_refresh=$7,lease_id=NULL,lease_until=NULL,updated_at=now()
          FROM email_links l, "User" u
          WHERE g.owner_uuid=$1 AND g.owner_user_id=$2 AND g.link_id=$3 AND g.sync_generation=$4 AND g.grant_generation=$5 AND g.lease_id=$6
            AND g.status='active' AND g.lease_until>now()
            AND u.id=g.owner_user_id AND u.rox_user_id=g.owner_uuid
            AND l.id=g.link_id AND l.rox_id=u.id AND l.provider='IMAP'
            AND l.fusionauth_user_id=g.owner_uuid::text AND lower(l.email_address)=lower(g.provider_email)
            AND l.sync_generation=$4 AND l.grant_generation=$5 AND l.is_sync_active
            AND l.disconnect_requested_at IS NULL AND l.deleting_at IS NULL AND NOT l.needs_reauth
        "#).bind(lease.owner).bind(&lease.owner_user_id).bind(lease.link).bind(lease.sync_generation).bind(lease.generation)
            .bind(lease.lease_id).bind(Json(sealed)).execute(&self.db).await.map_err(db_error)?.rows_affected();
        if count == 1 {
            Ok(())
        } else {
            Err(YandexMailError::InvalidAttempt)
        }
    }
    async fn release_refresh(
        &self,
        lease: &YandexRefreshLease,
        reauth: bool,
    ) -> Result<(), YandexMailError> {
        let mut tx = self.db.begin().await.map_err(db_error)?;
        let changed=sqlx::query(r#"
            UPDATE yandex_mail_oauth_grants g
            SET lease_id=NULL,lease_until=NULL,status=CASE WHEN $6 THEN 'reauth_required' ELSE status END,updated_at=now()
            WHERE owner_uuid=$1 AND owner_user_id=$2 AND link_id=$3 AND grant_generation=$4 AND lease_id=$5 AND status='active' AND sync_generation=$7
        "#).bind(lease.owner).bind(&lease.owner_user_id).bind(lease.link).bind(lease.generation).bind(lease.lease_id).bind(reauth).bind(lease.sync_generation)
           .execute(&mut *tx).await.map_err(db_error)?.rows_affected();
        if changed == 1 && reauth {
            sqlx::query(r#"
                UPDATE email_links SET needs_reauth=true WHERE id=$1 AND rox_id=$2 AND provider='IMAP'
                    AND sync_generation=$3 AND grant_generation=$4 AND disconnect_requested_at IS NULL AND deleting_at IS NULL
            "#).bind(lease.link).bind(&lease.owner_user_id).bind(lease.sync_generation).bind(lease.generation)
              .execute(&mut *tx).await.map_err(db_error)?;
        }
        tx.commit().await.map_err(db_error)
    }
}
#[cfg(test)]
mod test;
