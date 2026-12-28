-- Bring the database's sign-in senders level with
-- email_types::sign_in_email::SIGN_IN_SENDERS; a test compares them. The
-- three addresses at the former domain stay: the list only grows, so mail
-- already recognised is still recognised.
--
-- Replacing the function locks no table, and the triggers that call it pick
-- it up at once in sessions already open. It waits for no writer either, so
-- the next two migrations wait for the open ones before the last one flags
-- the threads that already hold such mail.
--
-- Each address is its local part and domain joined, and the body stays a
-- single expression without a subquery so the planner inlines it, for the
-- reasons in 20261210235103_email_thread_hidden_reason.sql.
CREATE OR REPLACE FUNCTION email_is_macro_sign_in_address(address TEXT)
RETURNS BOOLEAN LANGUAGE SQL IMMUTABLE PARALLEL SAFE AS $$
    SELECT lower(address) IN (
        'auth' || '@' || 'rox.one',
        'authdev' || '@' || 'rox.one',
        'auth-local' || '@' || 'rox.one',
        'welcome' || '@' || 'rox.one',
        'noreply' || '@' || 'macro.local',
        'auth' || '@' || 'macro.com',
        'authdev' || '@' || 'macro.com',
        'auth-local' || '@' || 'macro.com'
    )
$$;
