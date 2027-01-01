-- The foreign key briefly locks `bots` against writes; give up instead of
-- queueing in front of others.
SET LOCAL lock_timeout = '5s';

-- The computers personal bots have open. A new table only, owned by
-- crates/ai/cloud_agents/bots, and apart from `bot_browser_sessions`: the
-- release before this one counts on that table's shape. A row goes a day after
-- its computer is closed and paid for; the cascade covers hard deletes of a bot.

-- One computer. The row comes first, with what the owner's daily limit sets
-- aside for it, and gets its host's id once the computer is on. Nothing that
-- opens it is kept here.
CREATE TABLE bot_computer_sessions (
    id UUID PRIMARY KEY,
    bot_id UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    -- The bot's owner, who pays.
    user_id TEXT NOT NULL,
    agent_session_id UUID NOT NULL,
    -- The routine's run it was opened in, when the daily limit admitted one.
    run_id UUID,
    routine_id UUID,
    routine_root_id UUID,
    -- The host's id.
    host_id TEXT UNIQUE,
    price_per_hour_micros BIGINT NOT NULL,
    -- NULL until the limit admits it.
    reserved_micros BIGINT,
    -- The time and money recorded in ai_usage so far.
    charged_secs BIGINT NOT NULL DEFAULT 0,
    charged_micros BIGINT NOT NULL DEFAULT 0,
    opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Since when the owner has it; the bot's steps are refused while they do.
    taken_at TIMESTAMPTZ,
    -- They are giving it back: no more links to control it are made.
    handing_back BOOLEAN NOT NULL DEFAULT FALSE,
    -- How often they took it over, so that a step of the bot can tell whether
    -- they had it meanwhile.
    turns INTEGER NOT NULL DEFAULT 0,
    -- Off; its time ends here.
    closed_at TIMESTAMPTZ,
    -- Closed, and all of its time recorded.
    finished_at TIMESTAMPTZ
);

-- An owner's for their daily limit.
CREATE INDEX bot_computer_sessions_unfinished_idx
    ON bot_computer_sessions (user_id) WHERE finished_at IS NULL;

-- A bot has one computer at a time.
CREATE UNIQUE INDEX bot_computer_sessions_one_open_idx
    ON bot_computer_sessions (bot_id) WHERE closed_at IS NULL;
