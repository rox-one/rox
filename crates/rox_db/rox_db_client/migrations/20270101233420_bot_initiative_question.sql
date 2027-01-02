-- Foreign keys briefly lock the tables they name against writes; give up
-- instead of queueing in front of others.
SET LOCAL lock_timeout = '5s';

-- What personal bots asked their owners about themselves, at most once for each
-- topic of the living profile. The answers are kept in the profile only;
-- switching it off deletes the questions too.
CREATE TABLE bot_initiative_question (
    id UUID PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES person_profile (user_id) ON DELETE CASCADE,
    -- NULL once the bot is deleted: its topics are still not asked about again.
    bot_id UUID REFERENCES bots (id) ON DELETE SET NULL,
    -- The message in the bot's chat that shows it. Not a foreign key: the
    -- message may be deleted.
    message_id UUID NOT NULL,
    -- A topic of the living profile, which the app validates.
    topic TEXT NOT NULL,
    question TEXT NOT NULL,
    -- Answers to choose from.
    options TEXT[] NOT NULL,
    state TEXT NOT NULL DEFAULT 'open',
    asked_at TIMESTAMPTZ NOT NULL,
    UNIQUE (user_id, topic)
);

CREATE INDEX bot_initiative_question_bot_idx ON bot_initiative_question (bot_id);
