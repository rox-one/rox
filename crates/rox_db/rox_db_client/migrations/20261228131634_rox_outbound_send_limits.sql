-- How many outside recipients each @rox.one mailbox has written to lately.
-- A send counts itself here before it goes out; rows older than two days are
-- deleted by later sends, so nothing refers to messages or mailboxes.
CREATE TABLE rox_outbound_sends (
    message_id UUID PRIMARY KEY,
    sender_handle TEXT NOT NULL,
    recipients INTEGER NOT NULL CHECK (recipients > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX rox_outbound_sends_created
    ON rox_outbound_sends (created_at);
