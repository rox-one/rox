-- Yandex consent completion receipts carry a digest, never the consent token.
SET LOCAL lock_timeout = '5s';
ALTER TABLE email_imap_connection_attempts
    ADD COLUMN yandex_grant_id UUID,
    ADD COLUMN yandex_completion_digest BYTEA,
    ADD CONSTRAINT email_imap_yandex_receipt_pair CHECK (
        (yandex_grant_id IS NULL AND yandex_completion_digest IS NULL)
        OR (yandex_grant_id IS NOT NULL AND yandex_grant_id = id AND octet_length(yandex_completion_digest) = 32 AND yandex_completion_digest IS NOT NULL)
    );
