-- The foreign key to "User" briefly locks it against writes; give up instead
-- of queueing in front of others.
SET LOCAL lock_timeout = '5s';

-- A person's private living profile. A row means that the person switched it
-- on; deleting the row deletes everything below it. Topics, sources and limits
-- are the app's, which validates them.
CREATE TABLE person_profile (
    user_id TEXT PRIMARY KEY REFERENCES "User"(id) ON DELETE CASCADE,
    time_zone TEXT NOT NULL,
    -- The language facts are written in.
    language TEXT NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_read_at TIMESTAMPTZ,
    next_read_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    read_lease_until TIMESTAMPTZ,
    failed_reads SMALLINT NOT NULL DEFAULT 0
);

CREATE INDEX person_profile_next_read_idx ON person_profile (next_read_at);

-- A part of the app the person lets the profile learn from. Everything the
-- person did there before read_through has been read.
CREATE TABLE person_profile_source (
    user_id TEXT NOT NULL REFERENCES person_profile(user_id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    read_through TIMESTAMPTZ,
    PRIMARY KEY (user_id, source)
);

-- One thing known about the person. A forgotten fact keeps only its text, so
-- that it is not learned again; the person can see and remove that too.
CREATE TABLE person_profile_fact (
    id UUID PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES person_profile(user_id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    text TEXT NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('guess', 'confirmed', 'forgotten')),
    confidence SMALLINT NOT NULL CHECK (confidence BETWEEN 0 AND 100),
    -- Where its evidence comes from, without repeats.
    sources TEXT[] NOT NULL DEFAULT '{}',
    noticed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- The last time something the person did or said supported it.
    supported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Names the answer that made it, so a repeated request makes one fact.
    answer_key TEXT
);

CREATE INDEX person_profile_fact_user_idx ON person_profile_fact (user_id, topic);
CREATE UNIQUE INDEX person_profile_fact_answer_idx
    ON person_profile_fact (user_id, answer_key) WHERE answer_key IS NOT NULL;

-- What a fact rests on: short descriptions of what the person did or said.
CREATE TABLE person_profile_evidence (
    id UUID PRIMARY KEY,
    fact_id UUID NOT NULL REFERENCES person_profile_fact(id) ON DELETE CASCADE,
    source TEXT NOT NULL,
    text TEXT NOT NULL,
    observed_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX person_profile_evidence_fact_idx
    ON person_profile_evidence (fact_id, observed_at DESC);

CREATE TABLE person_profile_history (
    id UUID PRIMARY KEY,
    fact_id UUID NOT NULL REFERENCES person_profile_fact(id) ON DELETE CASCADE,
    change TEXT NOT NULL,
    confidence SMALLINT NOT NULL CHECK (confidence BETWEEN 0 AND 100),
    changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX person_profile_history_fact_idx
    ON person_profile_history (fact_id, changed_at DESC);

-- What the app expects the person to do, and what they did.
CREATE TABLE person_profile_prediction (
    id UUID PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES person_profile(user_id) ON DELETE CASCADE,
    fact_id UUID NOT NULL REFERENCES person_profile_fact(id) ON DELETE CASCADE,
    text TEXT NOT NULL,
    made_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    due_at TIMESTAMPTZ NOT NULL,
    outcome TEXT NOT NULL DEFAULT 'open' CHECK (outcome IN ('open', 'hit', 'miss', 'unclear')),
    outcome_text TEXT,
    outcome_source TEXT,
    checked_at TIMESTAMPTZ,
    -- What the person said about a miss.
    explanation TEXT CHECK (explanation IN ('exception', 'changed'))
);

CREATE INDEX person_profile_prediction_user_idx
    ON person_profile_prediction (user_id, made_at DESC);
CREATE INDEX person_profile_prediction_fact_idx ON person_profile_prediction (fact_id);

-- Topics the person does not want the app to ask or learn about.
CREATE TABLE person_profile_closed_topic (
    user_id TEXT NOT NULL REFERENCES person_profile(user_id) ON DELETE CASCADE,
    topic TEXT NOT NULL,
    closed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, topic)
);
