-- A person's GitLab account, connected with an access token they made for it.
--
-- One row per person. The token is a KMS ciphertext sealed by `rox_kms` under
-- the purpose `gitlab-access-token` and bound to the person and the host, so a
-- row moved to another person, or pointed at another host, does not open.
CREATE TABLE gitlab_connections
(
    user_id            TEXT        NOT NULL PRIMARY KEY
                                   REFERENCES "User" ("id") ON DELETE CASCADE,
    -- The origin of their GitLab, such as `https://gitlab.com`.
    host               TEXT        NOT NULL,
    username           TEXT        NOT NULL,
    -- The last day the token works; null when GitLab did not tell.
    token_expires_on   DATE,
    token_ciphertext   BYTEA       NOT NULL,
    encryption_version SMALLINT    NOT NULL,
    kms_key_id         TEXT        NOT NULL,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT gitlab_connections_host_is_https
        CHECK (host LIKE 'https://_%'),
    CONSTRAINT gitlab_connections_ciphertext_not_empty
        CHECK (OCTET_LENGTH(token_ciphertext) > 0),
    CONSTRAINT gitlab_connections_encryption_version_positive
        CHECK (encryption_version > 0),
    CONSTRAINT gitlab_connections_kms_key_id_not_empty
        CHECK (kms_key_id <> '')
);
