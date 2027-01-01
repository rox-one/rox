-- Foreign keys briefly lock the table they name against writes; give up
-- instead of queueing in front of others.
SET LOCAL lock_timeout = '5s';

-- What a personal bot brought its owner on its own, and their answer. The
-- server keeps the last three months of it.
CREATE TABLE bot_initiative_proposal (
    id UUID PRIMARY KEY,
    bot_id UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    -- The message in the bot's chat that shows it. Not a foreign key: the
    -- message may be deleted, and the answer still counts.
    message_id UUID NOT NULL,
    -- Its place in that message, from 1.
    position SMALLINT NOT NULL,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    offer TEXT,
    state TEXT NOT NULL DEFAULT 'open',
    -- When one put off comes back. Moved on while it is being posted.
    postponed_until TIMESTAMPTZ,
    -- What else its owner doesn't want, for one declined.
    declined TEXT,
    brought_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX bot_initiative_proposal_bot_idx
    ON bot_initiative_proposal (bot_id, brought_at DESC);

-- What an owner told a bot not to bring, until they take it back. It has the
-- id of the proposal it was said of, and outlives it.
CREATE TABLE bot_initiative_refusal (
    id UUID PRIMARY KEY,
    bot_id UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    title TEXT NOT NULL,
    -- Whether anything like it is unwanted too.
    similar_too BOOLEAN NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX bot_initiative_refusal_bot_idx
    ON bot_initiative_refusal (bot_id, created_at DESC);

-- When a bot looked around and why it kept silent, for its owner to read. The
-- server keeps the last month of it.
CREATE TABLE bot_initiative_look (
    bot_id UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    at TIMESTAMPTZ NOT NULL,
    reason TEXT NOT NULL,
    outcome TEXT NOT NULL,
    note TEXT,
    PRIMARY KEY (bot_id, at)
);
