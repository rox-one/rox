-- no-transaction
-- Usage of a session recorded before the model gateway stamped
-- agent_session_id names the session only in `entity`. The session cost
-- report looks those rows up, which was a full scan. Rows with a session are
-- served by ai_usage_agent_session_created_idx and stay out of this one.
-- Built CONCURRENTLY so completions keep writing. No IF NOT EXISTS: a rerun
-- after an interrupted build fails here instead of leaving an unusable index.
-- An interruption can leave this index invalid, or valid but unrecorded;
-- either way run `DROP INDEX CONCURRENTLY ai_usage_unlinked_entity_idx` and
-- rerun.
CREATE INDEX CONCURRENTLY ai_usage_unlinked_entity_idx
    ON ai_usage (entity)
    WHERE agent_session_id IS NULL AND entity IS NOT NULL;
