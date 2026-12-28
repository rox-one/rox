-- Owner-scoped rate limit for server-side Apple credential discovery.
-- No passwords, provider URLs or Apple account identity in this table.
SET LOCAL lock_timeout = '5s';
CREATE TABLE calendar_icloud_enrollment_limits(
    owner_uuid UUID PRIMARY KEY REFERENCES rox_user(id) ON DELETE CASCADE,
    window_started_at TIMESTAMPTZ NOT NULL,
    attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 5)
);

ALTER TABLE calendar_independent_collections
    ADD COLUMN last_query_start TIMESTAMPTZ,
    ADD COLUMN last_query_end TIMESTAMPTZ,
    ADD COLUMN last_query_generation BIGINT,
    ADD CONSTRAINT calendar_icloud_query_coverage CHECK (
        (last_query_start IS NULL AND last_query_end IS NULL AND last_query_generation IS NULL)
        OR (last_query_start IS NOT NULL AND last_query_end IS NOT NULL AND last_query_start < last_query_end
            AND last_query_generation IS NOT NULL AND last_query_generation > 0)
    );
