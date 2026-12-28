-- The address to show instead of a person's login address, for each person who
-- chose to be shown by their Rox address. A person who has no row here is shown
-- by the address they sign in with.
CREATE VIEW person_shown_addresses AS
SELECT l.user_profile_id, l.account_id, h.normalized || '@rox.one' AS address
FROM public_profiles p
JOIN handles h ON h.account_id = p.owner_id AND h.state = 'active'
JOIN account_user_links l ON l.account_id = p.owner_id
WHERE p.owner_kind = 'account' AND p.show_rox_email;
