-- The requested ids whose address belongs to an account with another id, and
-- that id. One probe of User_lower_email_idx per id (at most 510). Sorting by an
-- expression keeps the planner from walking the primary key in order, which it
-- does when "User" has no statistics for lower(email). An id stored with
-- capitals folds to the requested one, so it is not listed.
SELECT
    requested.id AS "requested!",
    lower(account.id COLLATE "C") AS "current!"
FROM unnest($1::text[]) AS requested (id)
CROSS JOIN LATERAL (
    SELECT "User".id
    FROM "User"
    WHERE lower("User".email) = substr(requested.id, length('macro|') + 1)
    ORDER BY "User".id || ''
    LIMIT 1
) AS account
WHERE lower(account.id COLLATE "C") <> requested.id COLLATE "C"
