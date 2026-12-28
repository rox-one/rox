-- Flag the threads that already hold mail from or to the senders added by
-- 20261228071556_sign_in_senders_match_the_service.sql. The contacts come
-- from the contact domain index, their threads through the sender and
-- recipient contact indexes, as in
-- 20261210235106_flag_existing_sign_in_threads.sql. One statement, locking
-- only the threads it flags; running it again changes nothing.
SET LOCAL lock_timeout = '5s';

WITH sign_in_contacts AS MATERIALIZED (
    SELECT id FROM email_contacts
    WHERE lower(split_part(email_address, '@', 2)) = 'rox.one'
      AND email_is_macro_sign_in_address(email_address)
), sign_in_threads AS (
    SELECT m.thread_id
    FROM sign_in_contacts c
    JOIN email_messages m ON m.from_contact_id = c.id
    UNION
    SELECT m.thread_id
    FROM sign_in_contacts c
    JOIN email_message_recipients r ON r.contact_id = c.id
    JOIN email_messages m ON m.id = r.message_id
)
UPDATE email_threads t
SET hidden_reason = 'rox_sign_in'
FROM sign_in_threads s
WHERE t.id = s.thread_id AND t.hidden_reason IS NULL;
