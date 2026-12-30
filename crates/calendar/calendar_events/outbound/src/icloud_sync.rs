//! Private iCloud collection catalog and durable non-destructive cache.
//! The existing calendar event projection/outbox is not written here.
use super::{
    icloud_caldav::{
        CachedResourcePresence, CalDavError, CalendarResource, DiscoveredAccount, ICloudCalDav,
        ICloudEndpoint,
    },
    icloud_connection::{PgICloudConnections, erase_events, owner_open},
};
use calendar_events_core::independent_connection::{
    IndependentConnectionError as Error, IndependentConnectionScope,
};
use chrono::{DateTime, Utc};
use futures::{StreamExt, stream};
use rox_kms::Kms;
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

const LEASE_SECONDS: i64 = 90;
const RECHECK_LIMIT: usize = 6;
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
    /// Some report omissions still need individual authenticated verification.
    pub reconcile_pending: bool,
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
/// Why a calendar is read now.
#[derive(Clone, Copy, PartialEq, Eq)]
pub enum ICloudReadReason {
    /// Its scheduled time has come.
    Due,
    /// Its owner asked. This needn't wait for the schedule, but leaves a minute
    /// after the last complete read and the whole wait after one recorded as
    /// failed or unfinished.
    Owner,
}
/// PostgreSQL store for the independent CalDAV lane.
pub struct PgICloudSync(pub PgPool);
fn unavailable(_: sqlx::Error) -> Error {
    Error::Unavailable
}
/// Exact live connection of a real person whose account is open, locked for
/// this transaction.
pub(crate) async fn assert_current(
    tx: &mut Transaction<'_, Postgres>,
    scope: &IndependentConnectionScope,
) -> Result<(String, String), Error> {
    scope.validate()?;
    sqlx::query_as::<_,(String,String)>(concat!(r#"
    SELECT c.verified_principal,c.calendar_home FROM calendar_independent_connections c
      JOIN "User" u ON u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid
    WHERE c.id=$1 AND c.owner_uuid=$2 AND c.owner_user_id=$3 AND c.generation=$4
      AND c.provider='icloud_caldav' AND c.status='active' AND c.verified_principal IS NOT NULL AND c.calendar_home IS NOT NULL
      AND NOT COALESCE(u."isAgent",false)
      AND "#,owner_open!(),r#"
    FOR UPDATE OF c
 "#)).bind(scope.connection).bind(scope.owner).bind(&scope.actor).bind(scope.generation).fetch_optional(&mut **tx)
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
        let rows: Vec<(Uuid, String, bool, Option<DateTime<Utc>>,Option<DateTime<Utc>>,Option<DateTime<Utc>>,Option<i64>,bool,bool,bool,bool)> = sqlx::query_as(
            r#"
      SELECT k.id,k.display_name,k.selected,k.last_synced_at,k.last_query_start,k.last_query_end,k.last_query_generation,k.can_create,k.can_update,k.can_delete,k.reconcile_pending FROM calendar_independent_collections k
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
                    reconcile_pending,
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
                    reconcile_pending,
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
        last_query_generation=CASE WHEN selected<>$3 THEN NULL ELSE last_query_generation END,
        reconcile_pending=CASE WHEN selected<>$3 THEN false ELSE reconcile_pending END
      WHERE connection_id=$1 AND id=$2
    "#).bind(scope.connection).bind(collection).bind(selected).execute(&mut *tx).await.map_err(unavailable)?.rows_affected();
        if count != 1 {
            return Err(Error::Changed);
        }
        // No one can read the events of an unselected calendar, and selecting
        // it again reads them anew.
        if !selected {
            erase_events(&mut tx, scope.connection, Some(collection)).await?;
        }
        tx.commit().await.map_err(unavailable)
    }
    /// Claim one selected calendar, due or sooner if its owner asked. No database lock is held during provider I/O.
    pub async fn claim(
        &self,
        scope: &IndependentConnectionScope,
        collection: Uuid,
        reason: ICloudReadReason,
    ) -> Result<ICloudSyncLease, Error> {
        let mut tx = self.0.begin().await.map_err(unavailable)?;
        let (_, home) = assert_current(&mut tx, scope).await?;
        let nonce = Uuid::now_v7();
        let (href,selection_generation):(String,i64)=sqlx::query_as(r#"
      UPDATE calendar_independent_collections SET lease_id=$3,lease_until=now()+make_interval(secs=>$4::double precision)
      WHERE connection_id=$1 AND id=$2 AND selected AND (next_due_at<=now() OR ($5 AND NOT reconcile_pending AND last_synced_at<=now()-interval '1 minute')) AND (lease_id IS NULL OR lease_until<=now()) AND (write_lease_until IS NULL OR write_lease_until<=now())
      RETURNING href,selection_generation
    "#).bind(scope.connection).bind(collection).bind(nonce).bind(LEASE_SECONDS as f64)
      .bind(reason == ICloudReadReason::Owner)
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
    async fn recheck_candidates(
        &self,
        lease: &ICloudSyncLease,
        resources: &[CalendarResource],
    ) -> Result<Vec<(String, String)>, Error> {
        let reported: Vec<_> = resources.iter().map(|r| r.href.href().to_owned()).collect();
        sqlx::query_as::<_,(String,String)>(r#"SELECT r.href,r.etag FROM calendar_independent_resources r
          JOIN calendar_independent_collections k ON k.id=r.collection_id
          JOIN calendar_independent_connections c ON c.id=k.connection_id AND r.connection_generation=c.generation
          JOIN "User" u ON u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid
          WHERE k.id=$1 AND c.id=$2 AND c.owner_uuid=$3 AND c.owner_user_id=$4 AND c.generation=$5 AND c.status='active'
             AND c.provider='icloud_caldav' AND NOT COALESCE(u."isAgent",false) AND k.selected AND k.selection_generation=$6
             AND k.lease_id=$7 AND k.lease_until>clock_timestamp() AND NOT(r.href=ANY($8::text[]))
             AND (r.presence_verified_at IS NULL OR (r.last_report_seen_at IS NOT NULL AND r.presence_verified_at<=r.last_report_seen_at) OR r.presence_verified_at<clock_timestamp()-interval '24 hours')
          ORDER BY r.presence_attempted_at NULLS FIRST,r.href LIMIT $9"#)
          .bind(lease.collection).bind(lease.scope.connection).bind(lease.scope.owner).bind(&lease.scope.actor).bind(lease.scope.generation)
          .bind(lease.selection_generation).bind(lease.nonce).bind(reported).bind((RECHECK_LIMIT+1) as i64)
          .fetch_all(&self.0).await.map_err(unavailable)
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
        self.commit_rechecked(
            lease,
            resources,
            starts_at,
            ends_at,
            resources.len(),
            &[],
            &[],
            false,
        )
        .await
    }
    async fn commit_rechecked(
        &self,
        lease: &ICloudSyncLease,
        resources: &[CalendarResource],
        starts_at: DateTime<Utc>,
        ends_at: DateTime<Utc>,
        reported_count: usize,
        missing: &[(String, String)],
        attempted: &[(String, String)],
        pending: bool,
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
        if reported_count > resources.len()
            || missing.len() > RECHECK_LIMIT
            || attempted.len() > RECHECK_LIMIT
            || missing
                .iter()
                .any(|(href, _)| resources.iter().any(|r| r.href.href() == href))
        {
            return Err(Error::Invalid);
        }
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
        let reported: Vec<bool> = (0..resources.len())
            .map(|index| index < reported_count)
            .collect();
        sqlx::query(r#"
      INSERT INTO calendar_independent_resources(collection_id,href,etag,ical,connection_generation,presence_verified_at,presence_attempted_at,last_report_seen_at)
         SELECT $1,href,etag,ical,$5,now(),now(),CASE WHEN is_report THEN now() END FROM unnest($2::text[],$3::text[],$4::text[],$6::boolean[]) AS r(href,etag,ical,is_report)
      ON CONFLICT(collection_id,href) DO UPDATE SET etag=EXCLUDED.etag,ical=EXCLUDED.ical,
         connection_generation=EXCLUDED.connection_generation,
         updated_at=CASE WHEN calendar_independent_resources.etag<>EXCLUDED.etag OR calendar_independent_resources.connection_generation<>EXCLUDED.connection_generation THEN now() ELSE calendar_independent_resources.updated_at END,
         presence_verified_at=now(),presence_attempted_at=now(),last_report_seen_at=COALESCE(EXCLUDED.last_report_seen_at,calendar_independent_resources.last_report_seen_at)
    "#).bind(lease.collection).bind(hrefs).bind(etags).bind(data).bind(lease.scope.generation).bind(reported).execute(&mut *tx).await.map_err(unavailable)?;
        // Only exact per-resource GET 404/410 evidence from this live lease permits local removal.
        // Never send DELETE to Apple, and never delete just because REPORT omitted an object.
        for (href, etag) in missing {
            sqlx::query("DELETE FROM calendar_independent_resources WHERE collection_id=$1 AND href=$2 AND etag=$3 AND connection_generation=$4")
             .bind(lease.collection).bind(href).bind(etag).bind(lease.scope.generation).execute(&mut *tx).await.map_err(unavailable)?;
        }
        for (href, etag) in attempted {
            sqlx::query("UPDATE calendar_independent_resources SET presence_attempted_at=now() WHERE collection_id=$1 AND href=$2 AND etag=$3 AND connection_generation=$4")
             .bind(lease.collection).bind(href).bind(etag).bind(lease.scope.generation).execute(&mut *tx).await.map_err(unavailable)?;
        }
        let count=sqlx::query(r#"
      UPDATE calendar_independent_collections SET lease_id=NULL,lease_until=NULL,last_synced_at=now(),next_due_at=now()+CASE WHEN $8 THEN interval '2 minutes' ELSE interval '10 minutes' END,last_query_start=$5,last_query_end=$6,last_query_generation=$7,reconcile_pending=$8
      WHERE id=$1 AND connection_id=$2 AND selection_generation=$3 AND lease_id=$4 AND lease_until>clock_timestamp()
    "#).bind(lease.collection).bind(lease.scope.connection).bind(lease.selection_generation).bind(lease.nonce)
      .bind(starts_at).bind(ends_at).bind(lease.scope.generation).bind(pending).execute(&mut *tx).await.map_err(unavailable)?.rows_affected();
        if count != 1 {
            return Err(Error::Changed);
        }
        tx.commit().await.map_err(unavailable)
    }
    /// Release only one's own lease and back off. An older worker cannot clear a newer lease.
    pub async fn defer(&self, lease: &ICloudSyncLease) -> Result<(), Error> {
        sqlx::query(r#"
      UPDATE calendar_independent_collections SET lease_id=NULL,lease_until=NULL,next_due_at=now()+interval '2 minutes',reconcile_pending=true
      WHERE id=$1 AND connection_id=$2 AND selection_generation=$3 AND lease_id=$4
    "#).bind(lease.collection).bind(lease.scope.connection).bind(lease.selection_generation).bind(lease.nonce)
      .execute(&self.0).await.map_err(unavailable)?;
        Ok(())
    }
    /// Bounded internal scheduling candidates. Never expose this to users or
    /// agents; claim() independently repeats owner and selection fences.
    pub async fn due(
        &self,
        pilot_owner_ids: &[Uuid],
        limit: i64,
    ) -> Result<Vec<DueICloudCollection>, Error> {
        let rows:Vec<(Uuid,String,Uuid,i64,Uuid)>=sqlx::query_as(concat!(r#"
          SELECT c.owner_uuid,c.owner_user_id,c.id,c.generation,k.id
          FROM calendar_independent_collections k
          JOIN calendar_independent_connections c ON c.id=k.connection_id
          JOIN "User" u ON u.id=c.owner_user_id AND u.rox_user_id=c.owner_uuid
          WHERE c.owner_uuid=ANY($2::uuid[]) AND c.status='active' AND c.provider='icloud_caldav' AND c.verified_principal IS NOT NULL
            AND c.calendar_home IS NOT NULL AND k.selected AND k.next_due_at<=now()
            AND (k.lease_id IS NULL OR k.lease_until<=now()) AND (k.write_lease_until IS NULL OR k.write_lease_until<=now()) AND NOT COALESCE(u."isAgent",false)
            AND "#,owner_open!(),r#"
          ORDER BY k.next_due_at,k.id LIMIT $1
        "#)).bind(limit.clamp(1,20)).bind(pilot_owner_ids).fetch_all(&self.0).await.map_err(unavailable)?;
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

    /// Run one trusted owner-scoped bounded read of a claimed calendar.
    pub async fn sync_window<K: Kms>(
        &self,
        store: &PgICloudConnections<K>,
        transport: &ICloudCalDav,
        lease: ICloudSyncLease,
        start: DateTime<Utc>,
        end: DateTime<Utc>,
    ) -> Result<(), Error> {
        let scope = &lease.scope;
        let auth = match store.credentials(scope).await {
            Ok(auth) => auth,
            Err(e) => {
                self.defer(&lease).await?;
                return Err(e);
            }
        };
        match transport.query(&lease.endpoint, start, end, &auth).await {
            Ok(mut resources) => {
                let reported_count = resources.len();
                let mut candidates = match self.recheck_candidates(&lease, &resources).await {
                    Ok(candidates) => candidates,
                    Err(error) => {
                        self.defer(&lease).await?;
                        return Err(error);
                    }
                };
                let mut pending = candidates.len() > RECHECK_LIMIT;
                candidates.truncate(RECHECK_LIMIT);
                let mut checks = stream::iter(candidates.into_iter().map(|(href, etag)| {
                    let collection = &lease.endpoint;
                    let auth = &auth;
                    async move {
                        let result = match ICloudEndpoint::from_server_href(&href) {
                            Ok(resource) => {
                                transport
                                    .inspect_cached_resource(collection, &resource, auth)
                                    .await
                            }
                            Err(error) => Err(error),
                        };
                        ((href, etag), result)
                    }
                }))
                .buffer_unordered(3);
                let mut missing = Vec::new();
                let mut attempted = Vec::new();
                let mut bytes = resources
                    .iter()
                    .try_fold(0usize, |sum, r| sum.checked_add(r.ical.len()))
                    .ok_or(Error::Invalid)?;
                while let Some((candidate, result)) = checks.next().await {
                    match result {
                        Ok(CachedResourcePresence::Missing) => missing.push(candidate),
                        Ok(CachedResourcePresence::Present(resource))
                            if resources.len() < 10_000
                                && resource.ical.len()
                                    <= (8 * 1024 * 1024usize).saturating_sub(bytes) =>
                        {
                            bytes += resource.ical.len();
                            resources.push(resource);
                        }
                        Err(CalDavError::ReauthRequired) => {
                            self.defer(&lease).await?;
                            store.require_reauth(scope).await?;
                            return Err(Error::Changed);
                        }
                        _ => {
                            pending = true;
                            attempted.push(candidate)
                        }
                    }
                }
                self.commit_rechecked(
                    &lease,
                    &resources,
                    start,
                    end,
                    reported_count,
                    &missing,
                    &attempted,
                    pending,
                )
                .await
            }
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
