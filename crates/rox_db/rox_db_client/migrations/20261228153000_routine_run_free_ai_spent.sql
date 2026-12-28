SET LOCAL lock_timeout = '5s';

-- Constant default: no rewrite.
ALTER TABLE scheduled_action_run
    ADD COLUMN free_ai_spent_usd DOUBLE PRECISION NOT NULL DEFAULT 0;

COMMENT ON COLUMN scheduled_action_run.free_ai_spent_usd IS
    'What the run''s free AI has cost, at model prices. Once it reaches FREE_RUN_AI_USD, the run''s later calls count toward its owner''s allowance.';
