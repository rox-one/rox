-- A proven browser completion is durable before engine promotion. Reserved
-- grants have no pending-attempt FK or browser expiry; only active grants
-- can refresh, and only the exact fenced email receipt may activate reserved.
SET LOCAL lock_timeout = '5s';
ALTER TABLE yandex_mail_oauth_grants
    DROP CONSTRAINT yandex_mail_oauth_grants_status_check,
    ADD CONSTRAINT yandex_mail_oauth_grants_status_check
        CHECK (status IN ('pending', 'reserved', 'active', 'reauth_required', 'revoked')),
    ADD CONSTRAINT yandex_mail_oauth_reserved_receipt
        CHECK (status <> 'reserved' OR verification_id IS NOT NULL);
