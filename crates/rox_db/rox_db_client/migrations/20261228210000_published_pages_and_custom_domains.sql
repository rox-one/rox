-- Published pages (documents, notes, artifacts, databases) on user/team public
-- profiles and custom publication domains.
-- Strictly additive: creates only two new tables with no foreign keys to
-- existing tables so migration takes zero locks on existing tables.

CREATE TABLE IF NOT EXISTS published_pages (
    id UUID PRIMARY KEY,
    owner_kind TEXT NOT NULL CHECK (owner_kind IN ('account', 'team')),
    owner_id UUID NOT NULL,
    entity_id UUID,
    entity_kind TEXT NOT NULL DEFAULT 'document',
    slug TEXT NOT NULL,
    custom_title TEXT NOT NULL,
    description TEXT,
    content_snapshot TEXT,
    show_on_profile BOOLEAN NOT NULL DEFAULT TRUE,
    custom_domain_id UUID,
    published_at TIMESTAMPTZ,
    unpublished_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (owner_kind, owner_id, slug)
);

CREATE INDEX IF NOT EXISTS idx_published_pages_owner_active
    ON published_pages (owner_kind, owner_id, published_at DESC, slug ASC)
    WHERE published_at IS NOT NULL AND unpublished_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_published_pages_entity
    ON published_pages (owner_kind, owner_id, entity_id)
    WHERE entity_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_published_pages_domain_active
    ON published_pages (custom_domain_id, slug)
    WHERE custom_domain_id IS NOT NULL AND published_at IS NOT NULL AND unpublished_at IS NULL;

CREATE TABLE IF NOT EXISTS custom_publication_domains (
    id UUID PRIMARY KEY,
    owner_kind TEXT NOT NULL CHECK (owner_kind IN ('account', 'team')),
    owner_id UUID NOT NULL,
    hostname TEXT NOT NULL UNIQUE,
    verification_token TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending_dns'
        CHECK (status IN ('pending_dns', 'verified', 'failed')),
    root_page_slug TEXT,
    verified_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_custom_publication_domains_owner
    ON custom_publication_domains (owner_kind, owner_id, created_at DESC);
