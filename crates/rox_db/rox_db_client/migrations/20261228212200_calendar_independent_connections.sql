-- Independent external calendar connections have no email_links foreign key.
-- Legacy calendar_accounts and its event/source/outbox FKs remain untouched.
SET LOCAL lock_timeout = '5s';
CREATE TABLE calendar_independent_connections (
    id UUID PRIMARY KEY,
    owner_uuid UUID NOT NULL REFERENCES rox_user(id) ON DELETE CASCADE,
    owner_user_id TEXT NOT NULL REFERENCES "User"(id) ON UPDATE CASCADE ON DELETE CASCADE,
    provider TEXT NOT NULL CHECK (provider IN ('icloud_caldav')),
    login TEXT NOT NULL CHECK (length(login) BETWEEN 1 AND 254),
    generation BIGINT NOT NULL CHECK (generation > 0),
    status TEXT NOT NULL CHECK (status IN ('active','reauth_required','disconnected')),
    sealed_app_password JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((status = 'active') = (sealed_app_password IS NOT NULL))
);
CREATE UNIQUE INDEX calendar_independent_owner_login
    ON calendar_independent_connections(owner_uuid,provider,lower(login));
CREATE INDEX calendar_independent_owner
    ON calendar_independent_connections(owner_user_id,id);
