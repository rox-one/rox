-- Immutable recipe versions with separate activation state. Personal profiles only,
-- verified by the owning service on every transaction. No arbitrary code.
CREATE TABLE extension_personal_actions (
    profile_id UUID NOT NULL REFERENCES extension_profiles(id) ON DELETE CASCADE,
    owner_id TEXT NOT NULL REFERENCES "User"(id) ON DELETE CASCADE,
    action_id UUID NOT NULL,
    version BIGINT NOT NULL CHECK (version BETWEEN 1 AND 20),
    name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
    recipe TEXT NOT NULL CHECK (octet_length(recipe) BETWEEN 1 AND 8192),
    digest TEXT NOT NULL CHECK (digest ~ '^[0-9a-f]{64}$'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '30 days',
    retired_at TIMESTAMPTZ,
    activated_at TIMESTAMPTZ,
    activation_epoch BIGINT NOT NULL DEFAULT 0 CHECK (activation_epoch >= 0),
    PRIMARY KEY (profile_id, action_id, version),
    CHECK (retired_at IS NULL OR activated_at IS NULL)
);
CREATE UNIQUE INDEX extension_personal_actions_current
    ON extension_personal_actions(profile_id, action_id) WHERE retired_at IS NULL;
CREATE INDEX extension_personal_actions_owner
    ON extension_personal_actions(owner_id, profile_id);
