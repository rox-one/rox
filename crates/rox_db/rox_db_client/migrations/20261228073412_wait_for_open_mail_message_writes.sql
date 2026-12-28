-- Wait for every transaction that was already writing mail when
-- 20261228071556_sign_in_senders_match_the_service.sql replaced the sender
-- list. Its triggers may have read the old list, and the migration that flags
-- stored mail could not see its rows yet. Later writers use the new list.
--
-- SHARE mode conflicts only with writers. It is released at once, when this
-- file commits. The recipients table is locked in a file of its own, so that
-- no transaction holds one hot table's lock while it waits for another's.
SET LOCAL lock_timeout = '5s';

LOCK TABLE email_messages IN SHARE MODE;
