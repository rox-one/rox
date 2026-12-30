//! Dedicated iCloud app-password persistence. No OAuth bearer-token port or
//! email-link row is involved. Call only from the authenticated calendar host.
use calendar_events_core::independent_connection::{
    IndependentConnectionError as Error, IndependentConnectionScope, IndependentConnectionStatus,
    validate_icloud_login,
};
use rox_kms::{
    ContextKey, EncryptionContext, EnvelopeCipher, Kms, KmsKeyId, Plaintext, Purpose,
    SchemeVersion, SealedEnvelope, SecretString,
};
use sqlx::{PgPool, Postgres, Transaction, types::Json};
use uuid::Uuid;

/// Encrypted, generation-bound app-password box. Host must supply a dedicated
/// iCloud-only KMS key, never the existing mail OAuth or IMAP password key.
pub struct ICloudCredentialCipher<K> {
    cipher: EnvelopeCipher<K>,
}
impl<K: Kms> ICloudCredentialCipher<K> {
    /// Build a cipher with an explicitly configured key.
    pub fn new(kms: K, key: KmsKeyId) -> Self {
        Self {
            cipher: EnvelopeCipher::writer(kms, key),
        }
    }
    /// Encrypt the provider app password; plaintext never enters the database.
    pub async fn seal(
        &self,
        scope: &IndependentConnectionScope,
        password: &SecretString,
    ) -> Result<SealedEnvelope, Error> {
        let value = password.expose();
        if value.is_empty()
            || value.len() > 256
            || value.chars().any(|c| c.is_control() || c.is_whitespace())
        {
            return Err(Error::Invalid);
        }
        self.cipher
            .seal(&context(scope)?, &Plaintext::new(value.as_bytes().to_vec()))
            .await
            .map_err(|_| Error::Unavailable)
    }
    /// Decrypt only within the exact owner, connection and generation context.
    pub async fn open(
        &self,
        scope: &IndependentConnectionScope,
        encrypted: &SealedEnvelope,
    ) -> Result<SecretString, Error> {
        self.cipher
            .open(&context(scope)?, encrypted)
            .await
            .map_err(|_| Error::Unavailable)?
            .into_secret_string()
            .map_err(|_| Error::Unavailable)
    }
}
fn context(scope: &IndependentConnectionScope) -> Result<EncryptionContext, Error> {
    scope.validate()?;
    let owner = scope.owner.to_string();
    let connection = scope.connection.to_string();
    let generation = scope.generation.to_string();
    EncryptionContext::new(
        Purpose::new("icloud-calendar-app-password"),
        SchemeVersion::new(1),
        &[
            (ContextKey::new("owner-id"), &owner),
            (ContextKey::new("connection-id"), &connection),
            (ContextKey::new("generation"), &generation),
        ],
    )
    .map_err(|_| Error::Invalid)
}
/// Ephemeral credentials for a trusted CalDAV adapter. Never serialize or log.
pub struct ICloudCredentials {
    login: String,
    password: SecretString,
}
impl ICloudCredentials {
    /// Ephemeral credentials for a trusted owner-authorized discovery request.
    /// No persistence or account activation happens until discovery succeeds.
    pub fn for_discovery(login: String, password: SecretString) -> Result<Self, Error> {
        validate_icloud_login(&login)?;
        let value = password.expose();
        if value.is_empty()
            || value.len() > 256
            || value.chars().any(|c| c.is_control() || c.is_whitespace())
        {
            return Err(Error::Invalid);
        }
        Ok(Self { login, password })
    }
    /// Apple Account login, not a CalDAV endpoint.
    pub fn login(&self) -> &str {
        &self.login
    }
    /// App password for fixed provider HTTPS Basic authentication.
    pub fn password(&self) -> &SecretString {
        &self.password
    }
}
impl std::fmt::Debug for ICloudCredentials {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("ICloudCredentials([REDACTED])")
    }
}
/// Owner-visible non-secret state, with no credential material.
pub struct ICloudConnectionSummary {
    /// Connection UUID in the independent namespace.
    pub id: Uuid,
    /// Apple Account login.
    pub login: String,
    /// Current fence for subsequent owner-authorized operations.
    pub generation: i64,
    /// Current local status.
    pub status: IndependentConnectionStatus,
}
/// PostgreSQL store for independent calendar connections.
pub struct PgICloudConnections<K> {
    db: PgPool,
    cipher: ICloudCredentialCipher<K>,
}
fn unavailable(_: sqlx::Error) -> Error {
    Error::Unavailable
}
fn changed(count: u64) -> Result<(), Error> {
    if count == 1 {
        Ok(())
    } else {
        Err(Error::Changed)
    }
}
/// SQL condition: the account of the owner of connection `c` may be worked for.
/// Closing or suspending an account leaves its connections and their schedule.
macro_rules! owner_open {
    () => {
        "NOT EXISTS (
            SELECT 1 FROM account_user_links link JOIN accounts account ON account.id=link.account_id
            WHERE (link.user_profile_id=c.owner_user_id OR link.rox_user_id=c.owner_uuid)
              AND account.status IN ('closed','suspended'))"
    };
}
pub(crate) use owner_open;

/// Erase the local copy of the events of a connection, or of one of its
/// calendars, and the text of its unfinished writes. Every reader asks for the
/// generation they belong to, so once that moves on no one can use them. The
/// caller holds the connection's row.
pub(crate) async fn erase_events(
    tx: &mut Transaction<'_, Postgres>,
    connection: Uuid,
    collection: Option<Uuid>,
) -> Result<(), Error> {
    sqlx::query(
        "DELETE FROM calendar_independent_resources r USING calendar_independent_collections k WHERE k.id=r.collection_id AND k.connection_id=$1 AND ($2::uuid IS NULL OR k.id=$2)",
    )
    .bind(connection)
    .bind(collection)
    .execute(&mut **tx)
    .await
    .map_err(unavailable)?;
    sqlx::query(
        "UPDATE calendar_independent_write_intents SET status='expired',payload=NULL,lease_id=NULL,lease_until=NULL,updated_at=now() WHERE connection_id=$1 AND ($2::uuid IS NULL OR collection_id=$2) AND status IN ('pending','in_flight','uncertain')",
    )
    .bind(connection)
    .bind(collection)
    .execute(&mut **tx)
    .await
    .map_err(unavailable)?;
    Ok(())
}
impl<K: Kms> PgICloudConnections<K> {
    /// Construct with a dedicated encryption key. No network request is made.
    pub fn new(db: PgPool, kms: K, key: KmsKeyId) -> Self {
        Self {
            db,
            cipher: ICloudCredentialCipher::new(kms, key),
        }
    }
    /// Trusted post-discovery enrollment: provider credentials must already have been
    /// verified at a fixed iCloud endpoint. The caller authenticates the owner,
    /// then supplies the canonical ROX actor and stable owner UUID; this store
    /// independently verifies that mapping and rejects agents.
    pub async fn create_verified(
        &self,
        scope: &IndependentConnectionScope,
        login: &str,
        password: &SecretString,
        discovery: &super::icloud_caldav::DiscoveredAccount,
    ) -> Result<(), Error> {
        scope.validate()?;
        validate_icloud_login(login)?;
        if scope.generation != 1 {
            return Err(Error::Invalid);
        }
        let encrypted = self.cipher.seal(scope, password).await?;
        let count=sqlx::query(r#"
            INSERT INTO calendar_independent_connections(id,owner_uuid,owner_user_id,provider,login,generation,status,sealed_app_password,verified_principal,calendar_home)
            SELECT $1,u.rox_user_id,u.id,'icloud_caldav',$4,1,'active',$5,$6,$7
            FROM "User" u WHERE u.rox_user_id=$2 AND u.id=$3 AND NOT COALESCE(u."isAgent",false)
            ON CONFLICT DO NOTHING
        "#).bind(scope.connection).bind(scope.owner).bind(&scope.actor).bind(login).bind(Json(encrypted))
          .bind(discovery.principal.href()).bind(discovery.home.href())
          .execute(&self.db).await.map_err(unavailable)?.rows_affected();
        changed(count)
    }
    /// Owner-only list; no delegation via inbox edges.
    pub async fn list(
        &self,
        owner: Uuid,
        actor: &str,
    ) -> Result<Vec<ICloudConnectionSummary>, Error> {
        let rows: Vec<(Uuid, String, i64, String)> = sqlx::query_as(
            r#"
          SELECT c.id,c.login,c.generation,c.status FROM calendar_independent_connections c
          JOIN "User" u ON u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid
          WHERE c.owner_uuid=$1 AND c.owner_user_id=$2 AND c.provider='icloud_caldav'
              AND NOT COALESCE(u."isAgent",false)
          ORDER BY c.created_at,c.id
        "#,
        )
        .bind(owner)
        .bind(actor)
        .fetch_all(&self.db)
        .await
        .map_err(unavailable)?;
        rows.into_iter()
            .map(|(id, login, generation, status)| {
                Ok(ICloudConnectionSummary {
                    id,
                    login,
                    generation,
                    status: match status.as_str() {
                        "active" => IndependentConnectionStatus::Active,
                        "reauth_required" => IndependentConnectionStatus::ReauthRequired,
                        "disconnected" => IndependentConnectionStatus::Disconnected,
                        _ => return Err(Error::Unavailable),
                    },
                })
            })
            .collect()
    }
    /// Load only an exact active credential scope; perform a second fence check
    /// after KMS access. A sync worker must also fence its writes after network I/O.
    pub async fn credentials(
        &self,
        scope: &IndependentConnectionScope,
    ) -> Result<ICloudCredentials, Error> {
        scope.validate()?;
        let (login, sealed): (String, Json<SealedEnvelope>) = sqlx::query_as(concat!(
            r#"
          SELECT c.login,c.sealed_app_password FROM calendar_independent_connections c
          JOIN "User" u ON u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid
          WHERE c.id=$1 AND c.owner_uuid=$2 AND c.owner_user_id=$3 AND c.generation=$4
            AND c.provider='icloud_caldav' AND c.status='active' AND NOT COALESCE(u."isAgent",false) AND "#,
            owner_open!()
        ))
        .bind(scope.connection)
        .bind(scope.owner)
        .bind(&scope.actor)
        .bind(scope.generation)
        .fetch_optional(&self.db)
        .await
        .map_err(unavailable)?
        .ok_or(Error::Changed)?;
        let password = self.cipher.open(scope, &sealed.0).await?;
        let still_active:bool=sqlx::query_scalar(concat!(r#"
          SELECT EXISTS(SELECT 1 FROM calendar_independent_connections c JOIN "User" u
            ON u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid
          WHERE c.id=$1 AND c.owner_uuid=$2 AND c.owner_user_id=$3 AND c.generation=$4
            AND c.provider='icloud_caldav' AND c.status='active' AND NOT COALESCE(u."isAgent",false) AND "#, owner_open!(), ")")).bind(scope.connection).bind(scope.owner).bind(&scope.actor).bind(scope.generation)
          .fetch_one(&self.db).await.map_err(unavailable)?;
        if !still_active {
            return Err(Error::Changed);
        }
        Ok(ICloudCredentials { login, password })
    }
    /// Replace credentials only after re-verifying the same Apple Account.
    /// The caller cannot select a new identity for a previously imported source.
    pub async fn reconnect_verified(
        &self,
        scope: &IndependentConnectionScope,
        verified_login: &str,
        password: &SecretString,
        discovery: &super::icloud_caldav::DiscoveredAccount,
    ) -> Result<IndependentConnectionScope, Error> {
        validate_icloud_login(verified_login)?;
        let next = scope.next_generation()?;
        let encrypted = self.cipher.seal(&next, password).await?;
        let mut tx = self.db.begin().await.map_err(unavailable)?;
        let count=sqlx::query(r#"
          UPDATE calendar_independent_connections c SET generation=$5,status='active',sealed_app_password=$6,updated_at=now()
          FROM "User" u WHERE c.id=$1 AND c.owner_uuid=$2 AND c.owner_user_id=$3 AND c.generation=$4
            AND c.provider='icloud_caldav' AND lower(c.login)=lower($7)
            AND c.verified_principal=$8 AND c.calendar_home=$9
            AND u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid AND NOT COALESCE(u."isAgent",false)
        "#).bind(scope.connection).bind(scope.owner).bind(&scope.actor).bind(scope.generation)
          .bind(next.generation).bind(Json(encrypted)).bind(verified_login)
          .bind(discovery.principal.href()).bind(discovery.home.href())
          .execute(&mut *tx).await.map_err(unavailable)?.rows_affected();
        changed(count)?;
        sqlx::query("UPDATE calendar_independent_collections SET lease_id=NULL,lease_until=NULL,write_lease_id=NULL,write_lease_until=NULL,can_create=false,can_update=false,can_delete=false,privilege_generation=privilege_generation+1,reconcile_pending=false,next_due_at=now(),last_synced_at=NULL,last_query_start=NULL,last_query_end=NULL,last_query_generation=NULL WHERE connection_id=$1")
          .bind(scope.connection).execute(&mut *tx).await.map_err(unavailable)?;
        erase_events(&mut tx, scope.connection, None).await?;
        tx.commit().await.map_err(unavailable)?;
        Ok(next)
    }
    /// Local disconnect: immediately fence and erase credentials and events. Never issue
    /// DELETEs or mutate the remote Apple calendar.
    pub async fn disconnect(
        &self,
        scope: &IndependentConnectionScope,
    ) -> Result<IndependentConnectionScope, Error> {
        self.release(scope, "disconnected").await
    }
    /// Provider rejected credentials: fence the worker and require owner reconnect.
    pub async fn require_reauth(
        &self,
        scope: &IndependentConnectionScope,
    ) -> Result<IndependentConnectionScope, Error> {
        self.release(scope, "reauth_required").await
    }
    async fn release(
        &self,
        scope: &IndependentConnectionScope,
        status: &str,
    ) -> Result<IndependentConnectionScope, Error> {
        let next = scope.next_generation()?;
        let mut tx = self.db.begin().await.map_err(unavailable)?;
        let count=sqlx::query(r#"
          UPDATE calendar_independent_connections c SET generation=$5,status=$6,sealed_app_password=NULL,updated_at=now()
          FROM "User" u WHERE c.id=$1 AND c.owner_uuid=$2 AND c.owner_user_id=$3 AND c.generation=$4
            AND c.provider='icloud_caldav' AND (c.status='active' OR ($6='disconnected' AND c.status='reauth_required'))
            AND u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid AND NOT COALESCE(u."isAgent",false)
        "#).bind(scope.connection).bind(scope.owner).bind(&scope.actor).bind(scope.generation)
          .bind(next.generation).bind(status).execute(&mut *tx).await.map_err(unavailable)?.rows_affected();
        changed(count)?;
        erase_events(&mut tx, scope.connection, None).await?;
        tx.commit().await.map_err(unavailable)?;
        Ok(next)
    }
}
#[cfg(test)]
mod test;
