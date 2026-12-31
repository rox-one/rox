-- no-transaction
-- Channel name search reads a person's address from "User".email, no longer
-- from their id. This is idx_user_address_parts_trgm over that column: the
-- local part, the domain without the last label, and the whole domain.
-- match_channel_names.sql spells each expression identically, or the planner
-- cannot use this index. fastupdate is off: accounts are added rarely, so a
-- pending list would fill over weeks and every search would read it.
-- idx_user_address_parts_trgm stays for servers released before this one.
-- Keep one statement: CONCURRENTLY cannot run in a multi-statement implicit transaction.
-- An interrupted build can leave an INVALID index; drop it before running this again.
-- Rollback: DROP INDEX CONCURRENTLY IF EXISTS idx_user_email_parts_trgm;
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_user_email_parts_trgm
    ON "User" USING gin (
        split_part(email, '@', 1) gin_trgm_ops,
        left(
            split_part(email, '@', 2),
            length(split_part(email, '@', 2)) - strpos(reverse(split_part(email, '@', 2)), '.')
        ) gin_trgm_ops,
        split_part(email, '@', 2) gin_trgm_ops
    )
    WITH (fastupdate = off);
