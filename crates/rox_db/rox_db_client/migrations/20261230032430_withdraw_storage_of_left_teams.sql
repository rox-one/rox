-- An account lends storage to one team. A person who left the team, or whose
-- team was deleted, kept that row, so they could not lend to another team and
-- the old one kept counting their storage. The quota engine recomputes a
-- team's shares from the remaining rows on its next change.
DELETE FROM team_storage_contributions c
WHERE NOT EXISTS (
    SELECT 1
    FROM account_user_links l
    JOIN team_user m ON m.user_id = l.user_profile_id
    WHERE l.account_id = c.account_id
      AND m.team_id = c.team_id
);
