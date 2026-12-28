-- Mailbox authorization is separate from FusionAuth sign-in.
-- Only verified encrypted data may be staged; no email_links writes.
SET LOCAL lock_timeout = '5s';

CREATE TABLE yandex_mail_oauth_attempts (
    id UUID PRIMARY KEY REFERENCES in_progress_user_link(id) ON DELETE CASCADE,
    owner_uuid UUID NOT NULL REFERENCES rox_user(id) ON DELETE CASCADE,
    owner_user_id TEXT NOT NULL REFERENCES "User"(id) ON UPDATE CASCADE ON DELETE CASCADE,
    device_id UUID NOT NULL,
    return_uri TEXT NOT NULL,
    candidate_link_id UUID NOT NULL,
    candidate_sync_generation BIGINT NOT NULL CHECK (candidate_sync_generation > 0),
    candidate_grant_generation BIGINT NOT NULL CHECK (candidate_grant_generation > 0),
    reconnect_link_id UUID,
    expected_email TEXT,
    expires_at TIMESTAMPTZ NOT NULL,
    sealed_pkce JSONB,
    claimed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((claimed_at IS NULL) = (sealed_pkce IS NOT NULL)),
    CHECK ((reconnect_link_id IS NULL) = (expected_email IS NULL)),
    CHECK (reconnect_link_id IS NULL OR reconnect_link_id = candidate_link_id)
);
CREATE INDEX yandex_mail_oauth_attempts_expiry ON yandex_mail_oauth_attempts (expires_at);

CREATE TABLE yandex_mail_oauth_grants (
    id UUID PRIMARY KEY,
    attempt_id UUID UNIQUE REFERENCES yandex_mail_oauth_attempts(id) ON DELETE CASCADE,
    owner_uuid UUID NOT NULL REFERENCES rox_user(id) ON DELETE CASCADE,
    owner_user_id TEXT NOT NULL REFERENCES "User"(id) ON UPDATE CASCADE ON DELETE CASCADE,
    link_id UUID NOT NULL,
    sync_generation BIGINT NOT NULL CHECK (sync_generation > 0),
    grant_generation BIGINT NOT NULL CHECK (grant_generation > 0),
    device_id UUID NOT NULL,
    provider_subject TEXT NOT NULL CHECK (length(provider_subject) > 0),
    provider_email TEXT NOT NULL CHECK (length(provider_email) > 0),
    status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'reauth_required', 'revoked')),
    sealed_refresh JSONB,
    completion_digest BYTEA CHECK (completion_digest IS NULL OR octet_length(completion_digest) = 32),
    verification_id UUID,
    expires_at TIMESTAMPTZ,
    lease_id UUID,
    lease_until TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (link_id, grant_generation),
    CHECK ((lease_id IS NULL) = (lease_until IS NULL)),
    CHECK ((status = 'revoked') = (sealed_refresh IS NULL)),
    CHECK (
        (status = 'pending' AND attempt_id IS NOT NULL AND completion_digest IS NOT NULL AND expires_at IS NOT NULL AND lease_id IS NULL)
        OR (status <> 'pending' AND attempt_id IS NULL AND completion_digest IS NULL AND expires_at IS NULL)
    ),
    CHECK (status <> 'active' OR verification_id IS NOT NULL)
);
CREATE INDEX yandex_mail_oauth_grants_owner ON yandex_mail_oauth_grants (owner_user_id, status);
CREATE INDEX yandex_mail_oauth_grants_pending_expiry ON yandex_mail_oauth_grants (expires_at) WHERE status = 'pending';
