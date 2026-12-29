//! Private iCloud collection catalog and durable non-destructive cache.
//! The existing calendar event projection/outbox is not written here.
use super::{
    icloud_caldav::{
        CalDavError, CalendarResource, DiscoveredAccount, ICloudCalDav, ICloudEndpoint,
    },
    icloud_connection::PgICloudConnections,
};
use calendar_events_core::independent_connection::{
    IndependentConnectionError as Error, IndependentConnectionScope,
};
use chrono::{DateTime, Utc};
use rox_kms::Kms;
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

const LEASE_SECONDS: i64 = 90;
/// Owner-visible collection metadata; no automatic selection or sharing.
pub struct ICloudCollectionSummary {
    /// Local collection ID.
    pub id: Uuid,
    /// Display name supplied by Apple.
    pub display_name: String,
    /// Whether the owner selected this collection.
    pub selected: bool,
    /// Latest discovered create capability (fresh permission is still required).
    pub can_create: bool,
    /// Latest discovered edit capability.
    pub can_update: bool,
    /// Latest discovered delete capability.
    pub can_delete: bool,
    /// Latest successful bounded query.
    pub last_synced_at: Option<DateTime<Utc>>,
    /// Latest proved query coverage, not an assertion of all-time completeness.
    pub coverage_start: Option<DateTime<Utc>>,
    /// Exclusive end of that query coverage.
    pub coverage_end: Option<DateTime<Utc>>,
    /// Credential generation which produced the coverage.
    pub coverage_generation: Option<i64>,
}
/// Exact durable lease, including both connection and selection generations.
pub struct ICloudSyncLease {
    scope: IndependentConnectionScope,
    collection: Uuid,
    endpoint: ICloudEndpoint,
    selection_generation: i64,
    nonce: Uuid,
}
/// A due private collection, scoped from current durable owner identity.
pub struct DueICloudCollection {
    /// Exact current owner/credential generation.
    pub scope: IndependentConnectionScope,
    /// Selected collection.
    pub collection: Uuid,
}
/// PostgreSQL store for the independent CalDAV lane.
pub struct PgICloudSync(pub PgPool);
fn unavailable(_: sqlx::Error) -> Error {
    Error::Unavailable
}
pub(crate) async fn assert_current(
    tx: &mut Transaction<'_, Postgres>,
    scope: &IndependentConnectionScope,
) -> Result<(String, String), Error> {
    scope.validate()?;
    sqlx::query_as::<_,(String,String)>(r#"
    SELECT c.verified_principal,c.calendar_home FROM calendar_independent_connections c
      JOIN "User" u ON u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid
    WHERE c.id=$1 AND c.owner_uuid=$2 AND c.owner_user_id=$3 AND c.generation=$4
      AND c.provider='icloud_caldav' AND c.status='active' AND c.verified_principal IS NOT NULL AND c.calendar_home IS NOT NULL
      AND NOT COALESCE(u."isAgent",false) FOR UPDATE OF c
 "#).bind(scope.connection).bind(scope.owner).bind(&scope.actor).bind(scope.generation).fetch_optional(&mut **tx)
    .await.map_err(unavailable)?.ok_or(Error::Changed)
}
impl PgICloudSync {
    /// Adopt a freshly discovered collection list only for the exact verified principal/home.
    /// Newly discovered calendars stay unselected. Missing calendars are never deleted.
    pub async fn record_discovery(
        &self,
        scope: &IndependentConnectionScope,
        discovery: &DiscoveredAccount,
    ) -> Result<(), Error> {
        if discovery.calendars.len() > 10_000 {
            return Err(Error::Invalid);
        }
        let mut tx = self.0.begin().await.map_err(unavailable)?;
        let (principal, home) = assert_current(&mut tx, scope).await?;
        if principal != discovery.principal.href() || home != discovery.home.href() {
            return Err(Error::Changed);
        }
        // Missing or omitted ACL data must never preserve a stale writable capability.
        let discovered: Vec<_> = discovery
            .calendars
            .iter()
            .map(|calendar| calendar.collection.href().to_owned())
            .collect();
        sqlx::query("UPDATE calendar_independent_collections SET can_create=false,can_update=false,can_delete=false,privilege_generation=privilege_generation+1 WHERE connection_id=$1 AND NOT(href=ANY($2::text[])) AND (can_create OR can_update OR can_delete)")
            .bind(scope.connection).bind(discovered).execute(&mut *tx).await.map_err(unavailable)?;
        for calendar in &discovery.calendars {
            if !discovery.home.member(&calendar.collection) || calendar.display_name.len() > 4096 {
                return Err(Error::Invalid);
            }
            sqlx::query(
                r#"
          INSERT INTO calendar_independent_collections(id,connection_id,href,display_name,can_create,can_update,can_delete)
            VALUES($1,$2,$3,$4,$5,$6,$7)
          ON CONFLICT(connection_id,href) DO UPDATE SET display_name=EXCLUDED.display_name,
            privilege_generation=CASE WHEN (calendar_independent_collections.can_create,calendar_independent_collections.can_update,calendar_independent_collections.can_delete)
             IS DISTINCT FROM (EXCLUDED.can_create,EXCLUDED.can_update,EXCLUDED.can_delete) THEN calendar_independent_collections.privilege_generation+1 ELSE calendar_independent_collections.privilege_generation END,
            can_create=EXCLUDED.can_create,can_update=EXCLUDED.can_update,can_delete=EXCLUDED.can_delete
        "#,
            )
            .bind(Uuid::now_v7())
            .bind(scope.connection)
            .bind(calendar.collection.href())
            .bind(&calendar.display_name)
            .bind(calendar.privileges.can_create)
            .bind(calendar.privileges.can_update)
            .bind(calendar.privileges.can_delete)
            .execute(&mut *tx)
            .await
            .map_err(unavailable)?;
        }
        tx.commit().await.map_err(unavailable)
    }
    /// List only this owner's exact active connection, never accessible email inboxes.
    pub async fn list(
        &self,
        scope: &IndependentConnectionScope,
    ) -> Result<Vec<ICloudCollectionSummary>, Error> {
        scope.validate()?;
        let rows: Vec<(Uuid, String, bool, Option<DateTime<Utc>>,Option<DateTime<Utc>>,Option<DateTime<Utc>>,Option<i64>,bool,bool,bool)> = sqlx::query_as(
            r#"
      SELECT k.id,k.display_name,k.selected,k.last_synced_at,k.last_query_start,k.last_query_end,k.last_query_generation,k.can_create,k.can_update,k.can_delete FROM calendar_independent_collections k
      JOIN calendar_independent_connections c ON c.id=k.connection_id
      JOIN "User" u ON u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid
      WHERE c.id=$1 AND c.owner_uuid=$2 AND c.owner_user_id=$3 AND c.generation=$4
        AND c.provider='icloud_caldav' AND c.status='active' AND NOT COALESCE(u."isAgent",false)
      ORDER BY k.display_name,k.id
    "#,
        )
        .bind(scope.connection)
        .bind(scope.owner)
        .bind(&scope.actor)
        .bind(scope.generation)
        .fetch_all(&self.0)
        .await
        .map_err(unavailable)?;
        Ok(rows
            .into_iter()
            .map(
                |(
                    id,
                    display_name,
                    selected,
                    last_synced_at,
                    coverage_start,
                    coverage_end,
                    coverage_generation,
                    can_create,
                    can_update,
                    can_delete,
                )| ICloudCollectionSummary {
                    id,
                    display_name,
                    selected,
                    last_synced_at,
                    coverage_start,
                    coverage_end,
                    coverage_generation,
                    can_create,
                    can_update,
                    can_delete,
                },
            )
            .collect())
    }
    /// Owner opt-in/out. Changing selection invalidates any in-flight read lease.
    pub async fn set_selected(
        &self,
        scope: &IndependentConnectionScope,
        collection: Uuid,
        selected: bool,
    ) -> Result<(), Error> {
        let mut tx = self.0.begin().await.map_err(unavailable)?;
        assert_current(&mut tx, scope).await?;
        let count=sqlx::query(r#"
      UPDATE calendar_independent_collections SET selected=$3,
        selection_generation=CASE WHEN selected<>$3 THEN selection_generation+1 ELSE selection_generation END,
        lease_id=CASE WHEN selected<>$3 THEN NULL ELSE lease_id END,
        lease_until=CASE WHEN selected<>$3 THEN NULL ELSE lease_until END,
        next_due_at=CASE WHEN selected<>$3 THEN now() ELSE next_due_at END,
        last_synced_at=CASE WHEN selected<>$3 THEN NULL ELSE last_synced_at END,
        last_query_start=CASE WHEN selected<>$3 THEN NULL ELSE last_query_start END,
        last_query_end=CASE WHEN selected<>$3 THEN NULL ELSE last_query_end END,
        last_query_generation=CASE WHEN selected<>$3 THEN NULL ELSE last_query_generation END
      WHERE connection_id=$1 AND id=$2
    "#).bind(scope.connection).bind(collection).bind(selected).execute(&mut *tx).await.map_err(unavailable)?.rows_affected();
        if count != 1 {
            return Err(Error::Changed);
        }
        tx.commit().await.map_err(unavailable)
    }
    /// Claim one due selected calendar. No database lock is held during provider I/O.
    pub async fn claim(
        &self,
        scope: &IndependentConnectionScope,
        collection: Uuid,
    ) -> Result<ICloudSyncLease, Error> {
        let mut tx = self.0.begin().await.map_err(unavailable)?;
        let (_, home) = assert_current(&mut tx, scope).await?;
        let nonce = Uuid::now_v7();
        let (href,selection_generation):(String,i64)=sqlx::query_as(r#"
      UPDATE calendar_independent_collections SET lease_id=$3,lease_until=now()+make_interval(secs=>$4::double precision)
      WHERE connection_id=$1 AND id=$2 AND selected AND next_due_at<=now() AND (lease_id IS NULL OR lease_until<=now()) AND (write_lease_until IS NULL OR write_lease_until<=now())
      RETURNING href,selection_generation
    "#).bind(scope.connection).bind(collection).bind(nonce).bind(LEASE_SECONDS as f64)
      .fetch_optional(&mut *tx).await.map_err(unavailable)?.ok_or(Error::Changed)?;
        let endpoint = ICloudEndpoint::from_server_href(&href).map_err(|_| Error::Invalid)?;
        let home = ICloudEndpoint::from_server_href(&home).map_err(|_| Error::Invalid)?;
        if !home.member(&endpoint) {
            return Err(Error::Changed);
        }
        tx.commit().await.map_err(unavailable)?;
        Ok(ICloudSyncLease {
            scope: scope.clone(),
            collection,
            endpoint,
            selection_generation,
            nonce,
        })
    }
    /// Commit only exact live lease and owner, after successful bounded report.
    /// Never delete by absence: time-window coverage, recurrence or incomplete
    /// responses cannot establish deletion. No sync token is advanced here.
    pub async fn commit(
        &self,
        lease: &ICloudSyncLease,
        resources: &[CalendarResource],
        starts_at: DateTime<Utc>,
        ends_at: DateTime<Utc>,
    ) -> Result<(), Error> {
        if ends_at <= starts_at || ends_at - starts_at > chrono::Duration::days(366) {
            return Err(Error::Invalid);
        }
        if resources.len() > 10_000
            || resources.iter().any(|r| {
                !lease.endpoint.member(&r.href)
                    || r.ical.is_empty()
                    || r.ical.len() > 8 * 1024 * 1024
                    || r.etag.is_empty()
                    || r.etag.len() > 1024
            })
        {
            return Err(Error::Invalid);
        }
        let bytes = resources
            .iter()
            .try_fold(0usize, |sum, r| sum.checked_add(r.ical.len()))
            .ok_or(Error::Invalid)?;
        if bytes > 8 * 1024 * 1024 {
            return Err(Error::Invalid);
        }
        let mut tx = self.0.begin().await.map_err(unavailable)?;
        assert_current(&mut tx, &lease.scope).await?;
        let locked: Option<Uuid> = sqlx::query_scalar(
            r#"
       SELECT id FROM calendar_independent_collections WHERE id=$1 AND connection_id=$2 AND selected
         AND selection_generation=$3 AND lease_id=$4 AND lease_until>clock_timestamp() FOR UPDATE
    "#,
        )
        .bind(lease.collection)
        .bind(lease.scope.connection)
        .bind(lease.selection_generation)
        .bind(lease.nonce)
        .fetch_optional(&mut *tx)
        .await
        .map_err(unavailable)?;
        if locked.is_none() {
            return Err(Error::Changed);
        }
        let hrefs: Vec<_> = resources.iter().map(|r| r.href.href().to_owned()).collect();
        let etags: Vec<_> = resources.iter().map(|r| r.etag.clone()).collect();
        let data: Vec<_> = resources.iter().map(|r| r.ical.clone()).collect();
        sqlx::query(r#"
      INSERT INTO calendar_independent_resources(collection_id,href,etag,ical,connection_generation)
         SELECT $1,href,etag,ical,$5 FROM unnest($2::text[],$3::text[],$4::text[]) AS r(href,etag,ical)
      ON CONFLICT(collection_id,href) DO UPDATE SET etag=EXCLUDED.etag,ical=EXCLUDED.ical,
         connection_generation=EXCLUDED.connection_generation,updated_at=now()
      WHERE calendar_independent_resources.etag<>EXCLUDED.etag OR calendar_independent_resources.connection_generation<>EXCLUDED.connection_generation
    "#).bind(lease.collection).bind(hrefs).bind(etags).bind(data).bind(lease.scope.generation).execute(&mut *tx).await.map_err(unavailable)?;
        let count=sqlx::query(r#"
      UPDATE calendar_independent_collections SET lease_id=NULL,lease_until=NULL,last_synced_at=now(),next_due_at=now()+interval '10 minutes',last_query_start=$5,last_query_end=$6,last_query_generation=$7
      WHERE id=$1 AND connection_id=$2 AND selection_generation=$3 AND lease_id=$4 AND lease_until>clock_timestamp()
    "#).bind(lease.collection).bind(lease.scope.connection).bind(lease.selection_generation).bind(lease.nonce)
      .bind(starts_at).bind(ends_at).bind(lease.scope.generation).execute(&mut *tx).await.map_err(unavailable)?.rows_affected();
        if count != 1 {
            return Err(Error::Changed);
        }
        tx.commit().await.map_err(unavailable)
    }
    /// Release only one's own lease and back off. An older worker cannot clear a newer lease.
    pub async fn defer(&self, lease: &ICloudSyncLease) -> Result<(), Error> {
        sqlx::query(r#"
      UPDATE calendar_independent_collections SET lease_id=NULL,lease_until=NULL,next_due_at=now()+interval '2 minutes'
      WHERE id=$1 AND connection_id=$2 AND selection_generation=$3 AND lease_id=$4
    "#).bind(lease.collection).bind(lease.scope.connection).bind(lease.selection_generation).bind(lease.nonce)
      .execute(&self.0).await.map_err(unavailable)?;
        Ok(())
    }
    /// Bounded internal scheduling candidates. Never expose this to users or
    /// agents; claim() independently repeats owner and selection fences.
    pub async fn due(&self, limit: i64) -> Result<Vec<DueICloudCollection>, Error> {
        let rows:Vec<(Uuid,String,Uuid,i64,Uuid)>=sqlx::query_as(r#"
          SELECT c.owner_uuid,c.owner_user_id,c.id,c.generation,k.id
          FROM calendar_independent_collections k
          JOIN calendar_independent_connections c ON c.id=k.connection_id
          JOIN "User" u ON u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid
          WHERE c.status='active' AND c.provider='icloud_caldav' AND c.verified_principal IS NOT NULL
            AND c.calendar_home IS NOT NULL AND k.selected AND k.next_due_at<=now()
            AND (k.lease_id IS NULL OR k.lease_until<=now()) AND (k.write_lease_until IS NULL OR k.write_lease_until<=now()) AND NOT COALESCE(u."isAgent",false)
          ORDER BY k.next_due_at,k.id LIMIT $1
        "#).bind(limit.clamp(1,20)).fetch_all(&self.0).await.map_err(unavailable)?;
        Ok(rows
            .into_iter()
            .map(
                |(owner, actor, connection, generation, collection)| DueICloudCollection {
                    scope: IndependentConnectionScope {
                        owner,
                        actor,
                        connection,
                        generation,
                    },
                    collection,
                },
            )
            .collect())
    }

    /// Run one trusted owner-scoped bounded read. No global worker or public API
    /// is composed until the calendar projection and rollout gates are ready.
    pub async fn sync_window<K: Kms>(
        &self,
        store: &PgICloudConnections<K>,
        transport: &ICloudCalDav,
        scope: &IndependentConnectionScope,
        collection: Uuid,
        start: DateTime<Utc>,
        end: DateTime<Utc>,
    ) -> Result<(), Error> {
        let lease = self.claim(scope, collection).await?;
        let auth = match store.credentials(scope).await {
            Ok(auth) => auth,
            Err(e) => {
                self.defer(&lease).await?;
                return Err(e);
            }
        };
        match transport.query(&lease.endpoint, start, end, &auth).await {
            Ok(resources) => self.commit(&lease, &resources, start, end).await,
            Err(CalDavError::ReauthRequired) => {
                self.defer(&lease).await?;
                store.require_reauth(scope).await?;
                Err(Error::Changed)
            }
            Err(_) => {
                self.defer(&lease).await?;
                Err(Error::Unavailable)
            }
        }
    }
}
#[cfg(test)]
mod test;
