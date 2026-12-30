-- Explicit write permissions are independent of selection and default to deny.
SET LOCAL lock_timeout = '5s';
ALTER TABLE calendar_independent_collections
  ADD COLUMN can_create BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN can_update BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN can_delete BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN privilege_generation BIGINT NOT NULL DEFAULT 1 CHECK(privilege_generation>0),
  ADD COLUMN write_lease_id UUID,
  ADD COLUMN write_lease_until TIMESTAMPTZ,
  ADD CONSTRAINT calendar_independent_write_lease_pair CHECK((write_lease_id IS NULL)=(write_lease_until IS NULL)),
  ADD CONSTRAINT calendar_independent_collection_connection_id UNIQUE(connection_id,id);
-- Stable local opaque resource identifier; never expose Apple href to the write API.
ALTER TABLE calendar_independent_resources
 ADD COLUMN id UUID NOT NULL DEFAULT gen_random_uuid(),
 ADD CONSTRAINT calendar_independent_resource_id UNIQUE(id);
CREATE TABLE calendar_independent_write_intents (
  id UUID PRIMARY KEY,
  connection_id UUID NOT NULL,
  collection_id UUID NOT NULL,
  owner_uuid UUID NOT NULL,
  owner_user_id TEXT NOT NULL,
  connection_generation BIGINT NOT NULL CHECK(connection_generation>0),
  selection_generation BIGINT NOT NULL CHECK(selection_generation>0),
  privilege_generation BIGINT NOT NULL CHECK(privilege_generation>0),
  action TEXT NOT NULL CHECK(action IN ('create','update','delete')),
  href TEXT NOT NULL CHECK(length(href) BETWEEN 1 AND 4096),
  expected_etag TEXT CHECK(length(expected_etag) BETWEEN 2 AND 1024),
  payload TEXT CHECK(octet_length(payload) BETWEEN 1 AND 8388608),
  request JSONB NOT NULL CHECK(octet_length(request::text)<=262144),
  status TEXT NOT NULL CHECK(status IN ('pending','in_flight','confirmed','conflict','uncertain','forbidden','reauth')),
  lease_id UUID,
  lease_until TIMESTAMPTZ,
  result_etag TEXT CHECK(length(result_etag) BETWEEN 2 AND 1024),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY(connection_id,collection_id) REFERENCES calendar_independent_collections(connection_id,id) ON DELETE CASCADE,
  CHECK ((lease_id IS NULL)=(lease_until IS NULL)),
  CHECK ((status='in_flight')=(lease_id IS NOT NULL)),
  CHECK ((action='create' AND expected_etag IS NULL AND payload IS NOT NULL)
     OR (action='update' AND expected_etag IS NOT NULL AND payload IS NOT NULL)
     OR (action='delete' AND expected_etag IS NOT NULL AND payload IS NULL))
);
CREATE INDEX calendar_independent_write_owner ON calendar_independent_write_intents(owner_uuid,created_at);
