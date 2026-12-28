-- The same wait as the migration before this one, for transactions that were
-- writing recipients.
SET LOCAL lock_timeout = '5s';

LOCK TABLE email_message_recipients IN SHARE MODE;
