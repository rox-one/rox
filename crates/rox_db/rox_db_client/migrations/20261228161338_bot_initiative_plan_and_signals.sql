-- Foreign keys briefly lock the tables they name against writes; give up
-- instead of queueing in front of others.
SET LOCAL lock_timeout = '5s';

-- When a personal bot looks for things to propose and what it may bring, as
-- its owner chose. The server checks these before it writes them. A bot whose
-- owner turned it on before keeps to what they agreed to, the daily look:
-- hence no looks after events until they allow them.
ALTER TABLE bot_background_initiative
    ADD COLUMN on_schedule BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN on_events BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN kinds TEXT[] NOT NULL
        DEFAULT '{scenario,automation,collection,brief,insight}',
    -- The hours it may write in, in its owner's time zone.
    ADD COLUMN from_hour SMALLINT NOT NULL DEFAULT 9,
    ADD COLUMN until_hour SMALLINT NOT NULL DEFAULT 19,
    ADD COLUMN weekends BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN event_looks_a_day SMALLINT NOT NULL DEFAULT 3,
    -- When it last looked, taken before it starts.
    ADD COLUMN last_look_at TIMESTAMPTZ,
    -- The owner's day the looks after events are counted for, and how many.
    ADD COLUMN event_day DATE,
    ADD COLUMN event_looks SMALLINT NOT NULL DEFAULT 0,
    -- What it posted lately, the newest first, so it doesn't repeat itself.
    ADD COLUMN recent_proposals TEXT[] NOT NULL DEFAULT '{}';

-- What reached a bot's owner and waits for the bot's next look: which item,
-- never what it says. A look deletes what it takes, and what waited too long
-- is deleted unread.
CREATE TABLE bot_initiative_signal (
    bot_id UUID NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
    kind TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    first_at TIMESTAMPTZ NOT NULL,
    at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (bot_id, kind, entity_type, entity_id)
);

CREATE INDEX bot_initiative_signal_at_idx ON bot_initiative_signal (at);
