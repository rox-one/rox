-- no-transaction
-- A session's evidence counts the tool calls its owner approved and declined.
-- agent_session_tool_approval_pending holds only unanswered ones, so without
-- this index the count reads every approval ever asked for.
-- Must stay a single statement: sqlx sends no-transaction migrations as one
-- simple-query batch, and a multi-statement batch gets an implicit
-- transaction, which CONCURRENTLY forbids. If an interrupted deploy leaves an
-- INVALID index behind, IF NOT EXISTS will not rebuild it -- drop it by hand
-- and re-run. Check with:
--   SELECT indexrelid::regclass FROM pg_index WHERE NOT indisvalid;
-- Rollback: DROP INDEX CONCURRENTLY IF EXISTS agent_session_tool_approval_answered;
CREATE INDEX CONCURRENTLY IF NOT EXISTS agent_session_tool_approval_answered
    ON agent_session_tool_approval (agent_session_id)
    WHERE status IN ('approved', 'denied');
