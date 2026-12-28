-- The conversation in which a bot asked its owner for something and waits for
-- the answer, and when it was told. Empty for every other proposal.
SET LOCAL lock_timeout = '5s';

ALTER TABLE bot_change_proposals
    ADD COLUMN agent_session_id UUID,
    ADD COLUMN told_at TIMESTAMPTZ;
