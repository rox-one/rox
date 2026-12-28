-- Local cache reconciliation: absence from a bounded REPORT still never deletes.
SET LOCAL lock_timeout='5s';
ALTER TABLE calendar_independent_collections
 ADD COLUMN reconcile_pending BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE calendar_independent_resources
 ADD COLUMN presence_verified_at TIMESTAMPTZ,
 ADD COLUMN presence_attempted_at TIMESTAMPTZ,
 ADD COLUMN last_report_seen_at TIMESTAMPTZ;
CREATE INDEX calendar_independent_recheck_candidates
 ON calendar_independent_resources(collection_id,connection_generation,presence_attempted_at);
