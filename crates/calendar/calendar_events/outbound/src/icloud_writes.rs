//! Durable owner-fenced conditional CalDAV mutations. No host route enables this.
use super::{
    icloud_caldav::{
        CalendarResource, ICloudCalDav, ICloudEndpoint,
        writes::{
            ConditionalWritePlan, SimpleICloudEvent, SimpleICloudPatch, SimpleWriteError,
            SimpleWriteKind, WriteReceipt,
        },
    },
    icloud_connection::PgICloudConnections,
    icloud_sync::assert_current,
};
use calendar_events_core::independent_connection::IndependentConnectionScope;
use chrono::{DateTime, Utc};
use rox_kms::Kms;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;
const LEASE_SECONDS: i64 = 180;
/// Exact user-requested operation. An edit/delete references an already cached resource and visible strong ETag.
pub enum ICloudWriteRequest {
    /// A new simple event.
    Create(SimpleICloudEvent),
    /// Patch known fields on an existing simple object.
    Update {
        /// Opaque local cached resource ID.
        resource_id: Uuid,
        /// ETag originally observed by caller.
        etag: String,
        /// Explicit field changes.
        patch: SimpleICloudPatch,
    },
    /// Delete one explicitly selected simple object (not recurrence).
    Delete {
        /// Opaque local cached resource ID.
        resource_id: Uuid,
        /// ETag originally observed by caller.
        etag: String,
    },
}
impl ICloudWriteRequest {
    fn action(&self) -> &'static str {
        match self {
            Self::Create(_) => "create",
            Self::Update { .. } => "update",
            Self::Delete { .. } => "delete",
        }
    }
    fn fingerprint(&self) -> Value {
        match self {
            Self::Create(e) => {
                json!({"action":"create","time":e.time,"title":e.title,"description":e.description,"location":e.location})
            }
            Self::Update {
                resource_id,
                etag,
                patch,
            } => {
                json!({"action":"update","resourceId":resource_id,"etag":etag,"time":patch.time,"title":patch.title,"description_set":patch.description.is_some(),"description":patch.description,"location_set":patch.location.is_some(),"location":patch.location})
            }
            Self::Delete { resource_id, etag } => {
                json!({"action":"delete","resourceId":resource_id,"etag":etag})
            }
        }
    }
}
/// Durable receipt; conflict and uncertain are surfaced, never converted to success.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ICloudWriteStatus {
    /// Exact provider readback confirmed.
    Confirmed,
    /// Strong conditional request conflicted.
    Conflict,
    /// Request may have happened. Same operation only may reconcile, never resend.
    Uncertain,
    /// Another operation is in progress or still owns its lease.
    Busy,
    /// Disabled/unsupported/provider permission denied.
    Forbidden,
    /// Owner must reauthorize.
    ReauthRequired,
}
fn unavailable(_: sqlx::Error) -> SimpleWriteError {
    SimpleWriteError::Unavailable
}
fn scope_error(
    error: calendar_events_core::independent_connection::IndependentConnectionError,
) -> SimpleWriteError {
    use calendar_events_core::independent_connection::IndependentConnectionError as Error;
    match error {
        Error::Unavailable => SimpleWriteError::Unavailable,
        _ => SimpleWriteError::Invalid,
    }
}
fn from_status(status: &str) -> Result<ICloudWriteStatus, SimpleWriteError> {
    Ok(match status {
        "confirmed" => ICloudWriteStatus::Confirmed,
        "conflict" => ICloudWriteStatus::Conflict,
        "uncertain" | "expired" => ICloudWriteStatus::Uncertain,
        "forbidden" => ICloudWriteStatus::Forbidden,
        "reauth" => ICloudWriteStatus::ReauthRequired,
        "pending" | "in_flight" => ICloudWriteStatus::Busy,
        _ => return Err(SimpleWriteError::Invalid),
    })
}
fn status_name(status: ICloudWriteStatus) -> &'static str {
    match status {
        ICloudWriteStatus::Confirmed => "confirmed",
        ICloudWriteStatus::Conflict => "conflict",
        ICloudWriteStatus::Uncertain => "uncertain",
        ICloudWriteStatus::Busy => "uncertain",
        ICloudWriteStatus::Forbidden => "forbidden",
        ICloudWriteStatus::ReauthRequired => "reauth",
    }
}
fn kind(action: &str) -> Result<SimpleWriteKind, SimpleWriteError> {
    match action {
        "create" => Ok(SimpleWriteKind::Create),
        "update" => Ok(SimpleWriteKind::Update),
        "delete" => Ok(SimpleWriteKind::Delete),
        _ => Err(SimpleWriteError::Invalid),
    }
}
struct Lease {
    scope: IndependentConnectionScope,
    collection: Uuid,
    selection: i64,
    privilege: i64,
    operation: Uuid,
    nonce: Uuid,
    plan: ConditionalWritePlan,
    reconcile: bool,
}
enum Claim {
    Receipt(ICloudWriteStatus),
    Lease(Lease),
}
/// Store stays explicitly disabled unless a future host enables a separate runtime flag.
pub struct PgICloudWrites {
    db: PgPool,
    enabled: bool,
}
impl PgICloudWrites {
    /// Instantiate write store with explicit rollout gate (default false at host).
    pub fn new(db: PgPool, enabled: bool) -> Self {
        Self { db, enabled }
    }
    async fn reserve(
        &self,
        scope: &IndependentConnectionScope,
        collection: Uuid,
        operation: Uuid,
        request: &ICloudWriteRequest,
    ) -> Result<Claim, SimpleWriteError> {
        if !self.enabled {
            return Ok(Claim::Receipt(ICloudWriteStatus::Forbidden));
        }
        if operation.is_nil() {
            return Err(SimpleWriteError::Invalid);
        }
        let canonical = request.fingerprint().to_string();
        if canonical.len() > 262144 {
            return Err(SimpleWriteError::Invalid);
        }
        let digest: String = Sha256::digest(canonical.as_bytes())
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect();
        let fingerprint = json!(digest);
        let mut tx = self.db.begin().await.map_err(unavailable)?;
        let (_, home) = assert_current(&mut tx, scope).await.map_err(scope_error)?;
        let Some((href,selection,privilege,can_create,can_update,can_delete))=sqlx::query_as::<_,(String,i64,i64,bool,bool,bool)>(
  r#"SELECT href,selection_generation,privilege_generation,can_create,can_update,can_delete FROM calendar_independent_collections
     WHERE id=$1 AND connection_id=$2 AND selected FOR UPDATE"#).bind(collection).bind(scope.connection).fetch_optional(&mut *tx).await.map_err(unavailable)? else {return Err(SimpleWriteError::Invalid)};
        let endpoint = ICloudEndpoint::from_server_href(&href)?;
        if !ICloudEndpoint::from_server_href(&home)?.member(&endpoint) {
            return Err(SimpleWriteError::Invalid);
        }
        let allowed = match request {
            ICloudWriteRequest::Create(_) => can_create,
            ICloudWriteRequest::Update { .. } => can_update,
            ICloudWriteRequest::Delete { .. } => can_delete,
        };
        if !allowed {
            return Ok(Claim::Receipt(ICloudWriteStatus::Forbidden));
        }
        // Read only within exact owner + current scope. An ID belonging elsewhere never returns private data.
        let existing=sqlx::query_as::<_,(String,String,Option<String>,Option<String>,Value,String,i64,i64,bool)>(
  r#"SELECT action,href,expected_etag,payload,request,status,selection_generation,privilege_generation,
     COALESCE(lease_until>clock_timestamp(),false) FROM calendar_independent_write_intents
     WHERE id=$1 AND connection_id=$2 AND collection_id=$3 AND owner_uuid=$4 AND owner_user_id=$5 AND connection_generation=$6 FOR UPDATE"#)
     .bind(operation).bind(scope.connection).bind(collection).bind(scope.owner).bind(&scope.actor).bind(scope.generation).fetch_optional(&mut *tx).await.map_err(unavailable)?;
        let (plan, reconcile) = if let Some((
            action,
            href,
            etag,
            payload,
            stored_request,
            status,
            stored_selection,
            stored_privilege,
            live,
        )) = existing
        {
            if stored_request != fingerprint
                || stored_selection != selection
                || stored_privilege != privilege
            {
                return Err(SimpleWriteError::Invalid);
            }
            if live || !matches!(status.as_str(), "pending" | "in_flight" | "uncertain") {
                return Ok(Claim::Receipt(from_status(&status)?));
            }
            let plan = ConditionalWritePlan::restore(
                kind(&action)?,
                endpoint,
                ICloudEndpoint::from_server_href(&href)?,
                etag,
                payload,
            )?;
            (plan, status != "pending")
        } else {
            // Across replicas, admit only 30 new personal operations per ten minutes; retries of the same receipt are separate.
            let admitted:Option<i32>=sqlx::query_scalar(r#"INSERT INTO calendar_icloud_write_limits(owner_uuid,window_started_at,attempts) VALUES($1,clock_timestamp(),1)
              ON CONFLICT(owner_uuid) DO UPDATE SET window_started_at=CASE WHEN calendar_icloud_write_limits.window_started_at+interval '10 minutes'<=clock_timestamp() THEN clock_timestamp() ELSE calendar_icloud_write_limits.window_started_at END,
                attempts=CASE WHEN calendar_icloud_write_limits.window_started_at+interval '10 minutes'<=clock_timestamp() THEN 1 ELSE calendar_icloud_write_limits.attempts+1 END
              WHERE calendar_icloud_write_limits.window_started_at+interval '10 minutes'<=clock_timestamp() OR calendar_icloud_write_limits.attempts<30 RETURNING attempts"#)
              .bind(scope.owner).fetch_optional(&mut *tx).await.map_err(unavailable)?;
            if admitted.is_none() {
                return Err(SimpleWriteError::RateLimited);
            }
            // Reject an operation collision silently; never repurpose another owner's operation ID.
            let created: DateTime<Utc> = sqlx::query_scalar("SELECT clock_timestamp()")
                .fetch_one(&mut *tx)
                .await
                .map_err(unavailable)?;
            let plan = match request {
                ICloudWriteRequest::Create(event) => {
                    ConditionalWritePlan::create(endpoint, operation, created, event)?
                }
                ICloudWriteRequest::Update {
                    resource_id, etag, ..
                }
                | ICloudWriteRequest::Delete { resource_id, etag } => {
                    let Some((href,cached_etag,ical))=sqlx::query_as::<_,(String,String,String)>("SELECT href,etag,ical FROM calendar_independent_resources WHERE collection_id=$1 AND id=$2 AND connection_generation=$3")
        .bind(collection).bind(resource_id).bind(scope.generation).fetch_optional(&mut *tx).await.map_err(unavailable)? else {return Ok(Claim::Receipt(ICloudWriteStatus::Conflict))};
                    if &cached_etag != etag {
                        return Ok(Claim::Receipt(ICloudWriteStatus::Conflict));
                    }
                    let resource = CalendarResource {
                        href: ICloudEndpoint::from_server_href(&href)?,
                        etag: cached_etag,
                        ical,
                    };
                    match request {
                        ICloudWriteRequest::Update { patch, .. } => {
                            ConditionalWritePlan::update(endpoint, &resource, patch)?
                        }
                        _ => ConditionalWritePlan::delete(endpoint, &resource)?,
                    }
                }
            };
            let inserted=sqlx::query(r#"INSERT INTO calendar_independent_write_intents(id,connection_id,collection_id,owner_uuid,owner_user_id,connection_generation,selection_generation,privilege_generation,action,href,expected_etag,payload,request,status,created_at)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,'pending',$14) ON CONFLICT(id) DO NOTHING"#)
      .bind(operation).bind(scope.connection).bind(collection).bind(scope.owner).bind(&scope.actor).bind(scope.generation).bind(selection).bind(privilege).bind(request.action()).bind(plan.resource.href()).bind(&plan.expected_etag).bind(&plan.payload).bind(&fingerprint).bind(created)
      .execute(&mut *tx).await.map_err(unavailable)?.rows_affected();
            if inserted != 1 {
                return Err(SimpleWriteError::Invalid);
            }
            (plan, false)
        };
        let nonce = Uuid::now_v7();
        // Exclusive durable write lease: never race an active read or write lease.
        let count=sqlx::query(r#"UPDATE calendar_independent_collections SET write_lease_id=$3,write_lease_until=clock_timestamp()+make_interval(secs=>$4::double precision)
    WHERE id=$1 AND connection_id=$2 AND selected AND (lease_until IS NULL OR lease_until<=clock_timestamp()) AND (write_lease_until IS NULL OR write_lease_until<=clock_timestamp())"#)
    .bind(collection).bind(scope.connection).bind(nonce).bind(LEASE_SECONDS as f64).execute(&mut *tx).await.map_err(unavailable)?.rows_affected();
        if count != 1 {
            return Ok(Claim::Receipt(ICloudWriteStatus::Busy));
        }
        let count=sqlx::query(r#"UPDATE calendar_independent_write_intents SET status='in_flight',lease_id=$2,lease_until=clock_timestamp()+make_interval(secs=>$3::double precision),updated_at=now()
    WHERE id=$1 AND status IN ('pending','in_flight','uncertain') AND (lease_until IS NULL OR lease_until<=clock_timestamp())"#)
    .bind(operation).bind(nonce).bind(LEASE_SECONDS as f64).execute(&mut *tx).await.map_err(unavailable)?.rows_affected();
        if count != 1 {
            return Err(SimpleWriteError::Invalid);
        }
        tx.commit().await.map_err(unavailable)?;
        Ok(Claim::Lease(Lease {
            scope: scope.clone(),
            collection,
            selection,
            privilege,
            operation,
            nonce,
            plan,
            reconcile,
        }))
    }
    async fn fence(
        &self,
        tx: &mut Transaction<'_, Postgres>,
        l: &Lease,
    ) -> Result<(), SimpleWriteError> {
        assert_current(tx, &l.scope).await.map_err(scope_error)?;
        let row:Option<Uuid>=sqlx::query_scalar(r#"SELECT i.id FROM calendar_independent_write_intents i JOIN calendar_independent_collections k ON k.id=i.collection_id AND k.connection_id=i.connection_id
    WHERE i.id=$1 AND i.connection_id=$2 AND i.collection_id=$3 AND i.owner_uuid=$4 AND i.owner_user_id=$5 AND i.connection_generation=$6
    AND i.selection_generation=$7 AND k.selection_generation=$7 AND i.privilege_generation=$8 AND k.privilege_generation=$8 AND k.selected
    AND i.status='in_flight' AND i.lease_id=$9 AND k.write_lease_id=$9 AND i.lease_until>clock_timestamp() AND k.write_lease_until>clock_timestamp()
    AND CASE i.action WHEN 'create' THEN k.can_create WHEN 'update' THEN k.can_update WHEN 'delete' THEN k.can_delete ELSE false END FOR UPDATE OF k,i"#)
    .bind(l.operation).bind(l.scope.connection).bind(l.collection).bind(l.scope.owner).bind(&l.scope.actor).bind(l.scope.generation).bind(l.selection).bind(l.privilege).bind(l.nonce)
    .fetch_optional(&mut **tx).await.map_err(unavailable)?;
        if row.is_none() {
            return Err(SimpleWriteError::Uncertain);
        }
        Ok(())
    }
    async fn finish(
        &self,
        l: &Lease,
        outcome: Result<WriteReceipt, SimpleWriteError>,
    ) -> Result<ICloudWriteStatus, SimpleWriteError> {
        let mut tx = self.db.begin().await.map_err(unavailable)?;
        self.fence(&mut tx, l).await?;
        let (status, etag) = match outcome {
            Ok(receipt) => {
                let etag = if let Some(record) = receipt.resource {
                    if record.href != l.plan.resource {
                        return Err(SimpleWriteError::Uncertain);
                    }
                    sqlx::query(r#"INSERT INTO calendar_independent_resources(collection_id,href,etag,ical,connection_generation,presence_verified_at,presence_attempted_at) VALUES($1,$2,$3,$4,$5,now(),now())
        ON CONFLICT(collection_id,href) DO UPDATE SET etag=EXCLUDED.etag,ical=EXCLUDED.ical,connection_generation=EXCLUDED.connection_generation,updated_at=now(),presence_verified_at=now(),presence_attempted_at=now()"#)
        .bind(l.collection).bind(record.href.href()).bind(&record.etag).bind(record.ical).bind(l.scope.generation).execute(&mut *tx).await.map_err(unavailable)?;
                    Some(record.etag)
                } else {
                    if l.plan.kind != SimpleWriteKind::Delete {
                        return Err(SimpleWriteError::Uncertain);
                    }
                    sqlx::query("DELETE FROM calendar_independent_resources WHERE collection_id=$1 AND href=$2 AND connection_generation=$3")
        .bind(l.collection).bind(l.plan.resource.href()).bind(l.scope.generation).execute(&mut *tx).await.map_err(unavailable)?;
                    None
                };
                (ICloudWriteStatus::Confirmed, etag)
            }
            Err(SimpleWriteError::Conflict) if !l.reconcile => (ICloudWriteStatus::Conflict, None),
            Err(SimpleWriteError::Unsupported) => (ICloudWriteStatus::Forbidden, None),
            Err(SimpleWriteError::ReauthRequired) => (ICloudWriteStatus::ReauthRequired, None),
            Err(_) => (ICloudWriteStatus::Uncertain, None),
        };
        sqlx::query("UPDATE calendar_independent_write_intents SET status=$2,result_etag=$3,lease_id=NULL,lease_until=NULL,payload=CASE WHEN $2 IN ('confirmed','conflict','forbidden','reauth') THEN NULL ELSE payload END,updated_at=now() WHERE id=$1 AND lease_id=$4")
    .bind(l.operation).bind(status_name(status)).bind(etag).bind(l.nonce).execute(&mut *tx).await.map_err(unavailable)?;
        sqlx::query("UPDATE calendar_independent_collections SET write_lease_id=NULL,write_lease_until=NULL,next_due_at=now() WHERE id=$1 AND write_lease_id=$2")
    .bind(l.collection).bind(l.nonce).execute(&mut *tx).await.map_err(unavailable)?;
        tx.commit().await.map_err(unavailable)?;
        Ok(status)
    }
    /// Scrub stale uncertain payloads while retaining an idempotency tombstone.
    /// No network calls, no remote mutation, and never an active lease.
    pub async fn expire_receipts(&self) -> Result<(), SimpleWriteError> {
        if !self.enabled {
            return Ok(());
        }
        sqlx::query(r#"WITH expired AS (SELECT id FROM calendar_independent_write_intents WHERE status IN ('pending','in_flight','uncertain')
        AND updated_at<clock_timestamp()-interval '7 days' AND (lease_until IS NULL OR lease_until<=clock_timestamp())
        ORDER BY updated_at LIMIT 200 FOR UPDATE SKIP LOCKED)
       UPDATE calendar_independent_write_intents i SET status='expired',payload=NULL,lease_id=NULL,lease_until=NULL,updated_at=now() FROM expired e WHERE i.id=e.id"#)
      .execute(&self.db).await.map_err(unavailable)?;
        Ok(())
    }
    /// Execute one explicitly authorized operation, or reconcile the same exact receipt without resending.
    /// Caller must be a personal owner; no service/agent caller should invoke this API.
    pub async fn execute<K: Kms>(
        &self,
        store: &PgICloudConnections<K>,
        transport: &ICloudCalDav,
        scope: &IndependentConnectionScope,
        collection: Uuid,
        operation: Uuid,
        request: &ICloudWriteRequest,
    ) -> Result<ICloudWriteStatus, SimpleWriteError> {
        let lease = match self.reserve(scope, collection, operation, request).await? {
            Claim::Receipt(status) => return Ok(status),
            Claim::Lease(lease) => lease,
        };
        let auth = match store.credentials(scope).await {
            Ok(auth) => auth,
            Err(_) => return self.finish(&lease, Err(SimpleWriteError::Uncertain)).await,
        };
        let outcome = if lease.reconcile {
            match transport.verify_write_privileges(&lease.plan, &auth).await {
                Ok(()) => {
                    let mut tx = self.db.begin().await.map_err(unavailable)?;
                    self.fence(&mut tx, &lease).await?;
                    tx.commit().await.map_err(unavailable)?;
                    transport.readback(&lease.plan, &auth).await
                }
                Err(_) => Err(SimpleWriteError::Uncertain),
            }
        } else {
            match transport.verify_write_privileges(&lease.plan, &auth).await {
                Ok(()) => {
                    let mut tx = self.db.begin().await.map_err(unavailable)?;
                    self.fence(&mut tx, &lease).await?;
                    tx.commit().await.map_err(unavailable)?;
                    // The current lease was checked after provider ACL and immediately before the single conditional request.
                    transport.conditional_write(&lease.plan, &auth).await
                }
                Err(error) => Err(error),
            }
        };
        let status = self.finish(&lease, outcome).await?;
        if status == ICloudWriteStatus::ReauthRequired {
            store.require_reauth(scope).await.map_err(scope_error)?;
        }
        Ok(status)
    }
}

#[cfg(test)]
mod test {
    use super::*;
    #[test]
    fn patch_removal_and_no_change_have_distinct_operation_receipts() {
        let create = || ICloudWriteRequest::Update {
            resource_id: Uuid::from_u128(42),
            etag: "\"1\"".into(),
            patch: SimpleICloudPatch::default(),
        };
        let mut remove = create();
        if let ICloudWriteRequest::Update { patch, .. } = &mut remove {
            patch.description = Some(None);
        }
        assert_ne!(create().fingerprint(), remove.fingerprint());
    }
}
