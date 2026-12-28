-- no-transaction
-- The answers a conversation still has to be told, read every few seconds.
-- Keep this a single statement: SQLx batches would create an implicit
-- transaction. If an interrupted deploy leaves an INVALID index behind, IF NOT
-- EXISTS won't rebuild it: drop it by hand and run this again.
CREATE INDEX CONCURRENTLY IF NOT EXISTS bot_change_proposals_untold_idx
    ON bot_change_proposals (resolved_at)
    WHERE agent_session_id IS NOT NULL
      AND told_at IS NULL
      AND status IN ('applied', 'rejected');
