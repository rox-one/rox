//! Requests of new devices to be signed in by a device that already is
//! (`device_sign_in_requests`). Every step is one conditional statement, so
//! concurrent callers can't both take it.

use chrono::{DateTime, Duration, Utc};
use sqlx::PgPool;
use uuid::Uuid;

#[cfg(test)]
mod test;

/// SHA-256 of a code or a device's secret. Only hashes are stored.
pub(crate) type SecretHash = [u8; 32];

/// How many expired requests one new request clears away.
const EXPIRED_BATCH: i64 = 100;

/// How many waiting requests a person is shown at once.
const SHOWN_REQUESTS: i64 = 5;

/// The account a new device is signed in to.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Owner {
    pub account_id: Uuid,
    /// The profile whose session the device gets.
    pub user_id: String,
}

/// What the new device tells about itself, and the number both devices show.
#[derive(Debug, Clone)]
pub(crate) struct NewDevice {
    pub secret_hash: SecretHash,
    pub match_code: String,
    pub user_agent: Option<String>,
    pub expires_at: DateTime<Utc>,
}

/// A request that waits for the person's answer.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct WaitingRequest {
    pub id: Uuid,
    pub match_code: String,
    pub user_agent: Option<String>,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
}

/// The person's answer to a request.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Decision {
    Approve,
    Decline,
}

/// How the new device's session is made once the request is approved.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum RequestKind {
    /// The device scanned a code: it gets a fresh session.
    Link,
    /// The device proved the mailbox: its held session is released.
    EmailCode,
}

/// What a new device finds when it asks for its session.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) enum Taken {
    /// Approved, and taken by this call alone.
    Approved {
        kind: RequestKind,
        owner: Owner,
    },
    Waiting,
    Declined,
    /// Unknown, expired or already used.
    Gone,
}

/// Reads and writes `device_sign_in_requests`.
#[derive(Clone)]
pub(crate) struct DeviceSignInRequests(PgPool);

impl DeviceSignInRequests {
    pub(crate) fn new(db: PgPool) -> Self {
        Self(db)
    }

    /// Drops requests that ran out, whoever made them. Never part of a larger
    /// transaction: it would hold locks on other accounts' rows.
    async fn drop_expired(&self) -> Result<(), sqlx::Error> {
        sqlx::query!(
            "DELETE FROM device_sign_in_requests WHERE id IN (
                 SELECT id FROM device_sign_in_requests
                 WHERE expires_at <= now()
                 ORDER BY expires_at
                 LIMIT $1
                 FOR UPDATE SKIP LOCKED
             )",
            EXPIRED_BATCH,
        )
        .execute(&self.0)
        .await?;
        Ok(())
    }

    /// Stores a link code for `owner` in place of their unclaimed one.
    pub(crate) async fn offer_link(
        &self,
        owner: &Owner,
        code_hash: &SecretHash,
        lifetime: Duration,
    ) -> Result<(Uuid, DateTime<Utc>), sqlx::Error> {
        let id = Uuid::now_v7();
        let expires_at = Utc::now() + lifetime;
        self.drop_expired().await?;
        let mut tx = self.0.begin().await?;
        sqlx::query!(
            "DELETE FROM device_sign_in_requests WHERE account_id = $1 AND status = 'offered'",
            owner.account_id,
        )
        .execute(&mut *tx)
        .await?;
        sqlx::query!(
            "INSERT INTO device_sign_in_requests
                 (id, account_id, kind, user_id, status, link_code_hash, expires_at)
             VALUES ($1, $2, 'link', $3, 'offered', $4, $5)",
            id,
            owner.account_id,
            owner.user_id,
            code_hash.as_slice(),
            expires_at,
        )
        .execute(&mut *tx)
        .await?;
        tx.commit().await?;
        Ok((id, expires_at))
    }

    /// Whose code this is, while nobody claimed it.
    pub(crate) async fn link_owner(
        &self,
        code_hash: &SecretHash,
    ) -> Result<Option<Owner>, sqlx::Error> {
        sqlx::query_as!(
            Owner,
            "SELECT account_id, user_id FROM device_sign_in_requests
             WHERE link_code_hash = $1 AND status = 'offered' AND expires_at > now()",
            code_hash.as_slice(),
        )
        .fetch_optional(&self.0)
        .await
    }

    /// Spends the code for `device`. Only the first caller gets it.
    pub(crate) async fn claim_link(
        &self,
        code_hash: &SecretHash,
        device: &NewDevice,
    ) -> Result<Option<Owner>, sqlx::Error> {
        sqlx::query_as!(
            Owner,
            "UPDATE device_sign_in_requests
             SET status = 'waiting', device_secret_hash = $2, match_code = $3,
                 user_agent = $4, expires_at = $5
             WHERE link_code_hash = $1 AND status = 'offered' AND expires_at > now()
             RETURNING account_id, user_id",
            code_hash.as_slice(),
            device.secret_hash.as_slice(),
            device.match_code,
            device.user_agent,
            device.expires_at,
        )
        .fetch_optional(&self.0)
        .await
    }

    /// Asks for a device that proved the mailbox. Asking again with the same
    /// secret changes nothing. Returns the request's number and whether this
    /// call made it.
    pub(crate) async fn ask_by_email_code(
        &self,
        owner: &Owner,
        device: &NewDevice,
    ) -> Result<(String, bool), sqlx::Error> {
        self.drop_expired().await?;
        let mut tx = self.0.begin().await?;
        let made = sqlx::query_scalar!(
            "INSERT INTO device_sign_in_requests
                 (id, account_id, kind, user_id, status, device_secret_hash,
                  match_code, user_agent, expires_at)
             VALUES ($1, $2, 'email_code', $3, 'waiting', $4, $5, $6, $7)
             ON CONFLICT (device_secret_hash) DO NOTHING
             RETURNING id",
            Uuid::now_v7(),
            owner.account_id,
            owner.user_id,
            device.secret_hash.as_slice(),
            device.match_code,
            device.user_agent,
            device.expires_at,
        )
        .fetch_optional(&mut *tx)
        .await?
        .is_some();
        let match_code = sqlx::query_scalar!(
            r#"SELECT match_code AS "match_code!" FROM device_sign_in_requests
               WHERE device_secret_hash = $1"#,
            device.secret_hash.as_slice(),
        )
        .fetch_one(&mut *tx)
        .await?;
        tx.commit().await?;
        Ok((match_code, made))
    }

    /// The account's requests that wait for an answer, newest first.
    pub(crate) async fn waiting(
        &self,
        account_id: Uuid,
    ) -> Result<Vec<WaitingRequest>, sqlx::Error> {
        sqlx::query_as!(
            WaitingRequest,
            r#"SELECT id, match_code AS "match_code!", user_agent, created_at, expires_at
               FROM device_sign_in_requests
               WHERE account_id = $1 AND status = 'waiting' AND expires_at > now()
               ORDER BY created_at DESC
               LIMIT $2"#,
            account_id,
            SHOWN_REQUESTS,
        )
        .fetch_all(&self.0)
        .await
    }

    /// Answers a waiting request of the account. `false` when there is none.
    pub(crate) async fn decide(
        &self,
        account_id: Uuid,
        id: Uuid,
        decision: Decision,
    ) -> Result<bool, sqlx::Error> {
        let status = match decision {
            Decision::Approve => "approved",
            Decision::Decline => "declined",
        };
        let answered = sqlx::query!(
            "UPDATE device_sign_in_requests SET status = $3
             WHERE id = $1 AND account_id = $2 AND status = 'waiting' AND expires_at > now()",
            id,
            account_id,
            status,
        )
        .execute(&self.0)
        .await?;
        Ok(answered.rows_affected() == 1)
    }

    /// Spends an approved request. Only one caller ever gets
    /// [`Taken::Approved`].
    pub(crate) async fn take(&self, secret_hash: &SecretHash) -> Result<Taken, sqlx::Error> {
        let approved = sqlx::query!(
            "UPDATE device_sign_in_requests SET status = 'used'
             WHERE device_secret_hash = $1 AND status = 'approved' AND expires_at > now()
             RETURNING kind, account_id, user_id",
            secret_hash.as_slice(),
        )
        .fetch_optional(&self.0)
        .await?;
        if let Some(row) = approved {
            let kind = if row.kind == "link" {
                RequestKind::Link
            } else {
                RequestKind::EmailCode
            };
            let owner = Owner {
                account_id: row.account_id,
                user_id: row.user_id,
            };
            return Ok(Taken::Approved { kind, owner });
        }
        let status = sqlx::query_scalar!(
            "SELECT status FROM device_sign_in_requests
             WHERE device_secret_hash = $1 AND expires_at > now()",
            secret_hash.as_slice(),
        )
        .fetch_optional(&self.0)
        .await?;
        Ok(match status.as_deref() {
            // Approved between the two statements: the next poll takes it.
            Some("waiting" | "approved") => Taken::Waiting,
            Some("declined") => Taken::Declined,
            _ => Taken::Gone,
        })
    }

    /// Gives back an approval that [`Self::take`] spent on a session that
    /// could not be made, so that the device's next ask gets it.
    pub(crate) async fn give_back(&self, secret_hash: &SecretHash) -> Result<(), sqlx::Error> {
        sqlx::query!(
            "UPDATE device_sign_in_requests SET status = 'approved'
             WHERE device_secret_hash = $1 AND status = 'used' AND expires_at > now()",
            secret_hash.as_slice(),
        )
        .execute(&self.0)
        .await?;
        Ok(())
    }

    /// Ends the request of a device that no longer needs an answer. Returns
    /// whose it was, when it still waited for one.
    pub(crate) async fn withdraw(
        &self,
        secret_hash: &SecretHash,
    ) -> Result<Option<Owner>, sqlx::Error> {
        sqlx::query_as!(
            Owner,
            "DELETE FROM device_sign_in_requests
             WHERE device_secret_hash = $1 AND status IN ('waiting', 'approved')
             RETURNING account_id, user_id",
            secret_hash.as_slice(),
        )
        .fetch_optional(&self.0)
        .await
    }
}

/// Ends every open code and request of the account, for a person who signs
/// their other devices out.
pub(crate) async fn end_all_requests(db: &PgPool, account_id: Uuid) -> Result<(), sqlx::Error> {
    sqlx::query!(
        "DELETE FROM device_sign_in_requests WHERE account_id = $1",
        account_id,
    )
    .execute(db)
    .await?;
    Ok(())
}

/// The profile that signs in for a `handle@rox.one` address, for a person who
/// types their username. `None` when no person's account holds the handle.
pub(crate) async fn profile_of_handle(
    db: &PgPool,
    handle: &rox_user_id::handle::MailboxHandle,
) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar!(
        r#"SELECT l.user_profile_id AS "user_profile_id!"
           FROM handles h
           JOIN account_user_links l ON l.account_id = h.account_id
           WHERE h.normalized = $1 AND h.state = 'active' AND h.owner_kind = 'account'
             AND l.user_profile_id IS NOT NULL
           ORDER BY l.is_primary DESC, l.created_at
           LIMIT 1"#,
        handle.as_str(),
    )
    .fetch_optional(db)
    .await
}
