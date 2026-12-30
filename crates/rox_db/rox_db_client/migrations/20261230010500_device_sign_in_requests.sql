-- The foreign key locks accounts for a moment. Fail instead of queueing the
-- writes to accounts behind a long transaction.
SET LOCAL lock_timeout = '5s';

-- One new device asking to be signed in by a device that already is. Rows are
-- short-lived: each new request deletes the expired ones.
CREATE TABLE device_sign_in_requests (
    id UUID PRIMARY KEY,
    account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
    -- link: a signed-in device showed a code. email_code: the new device
    -- proved the mailbox and holds a registration session.
    kind TEXT NOT NULL CHECK (kind IN ('link', 'email_code')),
    -- The profile the new device is signed in as.
    user_id TEXT NOT NULL,
    status TEXT NOT NULL
        CHECK (status IN ('offered', 'waiting', 'approved', 'declined', 'used')),
    -- SHA-256 of the code in the QR code.
    link_code_hash BYTEA UNIQUE,
    -- SHA-256 of the secret only the new device holds.
    device_secret_hash BYTEA UNIQUE,
    -- Shown on both devices, so a person can tell the request is theirs.
    match_code TEXT,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    CHECK ((kind = 'link') = (link_code_hash IS NOT NULL)),
    CHECK (status = 'offered' OR (device_secret_hash IS NOT NULL AND match_code IS NOT NULL))
);

CREATE INDEX device_sign_in_requests_account
    ON device_sign_in_requests (account_id, created_at);
CREATE INDEX device_sign_in_requests_expires
    ON device_sign_in_requests (expires_at);
