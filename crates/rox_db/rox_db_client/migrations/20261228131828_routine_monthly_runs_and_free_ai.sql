SET LOCAL lock_timeout = '5s';

-- How many runs of a user's routines began in a UTC month. A plan's monthly
-- limit is checked against it as a run begins, in the run's own transaction.
CREATE TABLE scheduled_action_run_month (
    user_id TEXT NOT NULL REFERENCES "User" (id) ON DELETE CASCADE ON UPDATE CASCADE,
    -- The first day of the month.
    month DATE NOT NULL,
    runs INTEGER NOT NULL CHECK (runs >= 0),
    -- When a run was first refused for the limit, which its owner is told once.
    limit_reached_at TIMESTAMPTZ,
    PRIMARY KEY (user_id, month)
);

-- The month a run was counted in, so a run that is put off is taken out of the
-- month it was counted in. NULL for a trial, a refused run and every run from
-- before the count. No default: no rewrite.
ALTER TABLE scheduled_action_run
    ADD COLUMN counted_month DATE;

-- Constant default: no rewrite.
ALTER TABLE scheduled_action_run
    ADD COLUMN free_ai BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN scheduled_action_run.free_ai IS
    'It is one of the month''s runs whose AI Rox pays for: what it spends is recorded in ai_usage and counts toward no allowance.';
