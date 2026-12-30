-- The vault number of a personal password vault, for an account whose number is
-- not the one derived from its current id. An account without a row uses the
-- derived number, so existing vaults need no backfill.
SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS personal_password_vaults (
    user_id text PRIMARY KEY REFERENCES "User" (id) ON UPDATE CASCADE ON DELETE CASCADE,
    vault_id uuid NOT NULL UNIQUE
);
