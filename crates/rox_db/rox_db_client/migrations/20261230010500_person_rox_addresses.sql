-- The address other people are shown for each person with a Rox handle, instead
-- of the one they sign in with. A person without a handle has no row, and is
-- shown with no address.
--
-- takes_mail says that the person chose to be written to at it
-- (public_profiles.show_rox_email), so letters may be addressed there.
--
-- It takes over from person_shown_addresses, which only lists the people who
-- made that choice. That view stays for the servers of the previous release.
CREATE VIEW person_rox_addresses AS
SELECT
    l.user_profile_id,
    l.account_id,
    h.normalized || '@rox.one' AS address,
    COALESCE(p.show_rox_email, FALSE) AS takes_mail
FROM handles h
JOIN account_user_links l ON l.account_id = h.account_id
LEFT JOIN public_profiles p ON p.owner_kind = 'account' AND p.owner_id = h.account_id
WHERE h.owner_kind = 'account' AND h.state = 'active';
