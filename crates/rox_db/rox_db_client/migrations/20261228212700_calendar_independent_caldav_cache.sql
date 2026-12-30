-- Internal read-only CalDAV cache, isolated from legacy email-backed projections.
SET LOCAL lock_timeout = '5s';
ALTER TABLE calendar_independent_connections
    ADD COLUMN verified_principal TEXT,
    ADD COLUMN calendar_home TEXT,
    ADD CONSTRAINT calendar_independent_principal_pair CHECK
        ((verified_principal IS NULL) = (calendar_home IS NULL));

CREATE TABLE calendar_independent_collections (
    id UUID PRIMARY KEY,
    connection_id UUID NOT NULL REFERENCES calendar_independent_connections(id) ON DELETE CASCADE,
    href TEXT NOT NULL CHECK (length(href) BETWEEN 1 AND 4096),
    display_name TEXT NOT NULL CHECK (length(display_name) <= 4096),
    selected BOOLEAN NOT NULL DEFAULT false,
    selection_generation BIGINT NOT NULL DEFAULT 1 CHECK (selection_generation > 0),
    lease_id UUID,
    lease_until TIMESTAMPTZ,
    last_synced_at TIMESTAMPTZ,
    next_due_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (connection_id, href),
    CHECK ((lease_id IS NULL) = (lease_until IS NULL))
);
CREATE INDEX calendar_independent_collections_due
    ON calendar_independent_collections(next_due_at,id) WHERE selected;
CREATE TABLE calendar_independent_resources (
    collection_id UUID NOT NULL REFERENCES calendar_independent_collections(id) ON DELETE CASCADE,
    href TEXT NOT NULL CHECK(length(href) BETWEEN 1 AND 4096),
    etag TEXT NOT NULL CHECK(length(etag) BETWEEN 1 AND 1024),
    ical TEXT NOT NULL CHECK(octet_length(ical) BETWEEN 1 AND 8388608),
    connection_generation BIGINT NOT NULL CHECK(connection_generation > 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (collection_id,href)
);
