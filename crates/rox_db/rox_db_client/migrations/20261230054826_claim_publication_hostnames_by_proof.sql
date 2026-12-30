-- A hostname claimed without proof blocked its real owner, because hostname was
-- unique over all owners. Now each owner may claim a hostname once, and one
-- claim on it can be verified. The old constraint guarantees that both new
-- indexes can be built.
SET LOCAL lock_timeout = '5s';

ALTER TABLE custom_publication_domains
    DROP CONSTRAINT IF EXISTS custom_publication_domains_hostname_key;

CREATE UNIQUE INDEX IF NOT EXISTS idx_custom_publication_domains_owner_hostname
    ON custom_publication_domains (owner_kind, owner_id, hostname);

CREATE UNIQUE INDEX IF NOT EXISTS idx_custom_publication_domains_verified_hostname
    ON custom_publication_domains (hostname)
    WHERE status = 'verified';
