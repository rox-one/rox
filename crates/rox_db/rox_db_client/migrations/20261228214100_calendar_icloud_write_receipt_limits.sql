-- Separate rollout, request digest and bounded retention. No existing host could submit
-- a write prior to this migration; unexpected raw request records fail closed.
SET LOCAL lock_timeout='5s';
ALTER TABLE calendar_independent_write_intents
  DROP CONSTRAINT calendar_independent_write_intents_check2,
  DROP CONSTRAINT calendar_independent_write_intents_status_check,
  ADD CONSTRAINT calendar_icloud_write_status CHECK(status IN ('pending','in_flight','confirmed','conflict','uncertain','forbidden','reauth','expired')),
  ADD CONSTRAINT calendar_icloud_write_payload CHECK(
    (action='create' AND expected_etag IS NULL OR action IN ('update','delete') AND expected_etag IS NOT NULL)
    AND (CASE WHEN status IN ('pending','in_flight','uncertain') AND action IN ('create','update') THEN payload IS NOT NULL ELSE payload IS NULL END)
  ),
  ADD CONSTRAINT calendar_icloud_write_request_digest CHECK(jsonb_typeof(request)='string' AND (request#>>'{}') ~ '^[0-9a-f]{64}$');
CREATE TABLE calendar_icloud_write_limits (
  owner_uuid UUID PRIMARY KEY REFERENCES rox_user(id) ON DELETE CASCADE,
  window_started_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 30)
);
CREATE INDEX calendar_icloud_write_expiration ON calendar_independent_write_intents(updated_at) WHERE status IN ('pending','in_flight','uncertain');
