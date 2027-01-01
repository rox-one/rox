-- What the first person did on 2027-01-05 (read until 2027-01-06), beside what
-- must not be read: other people's work, bots' work, deleted, private and
-- declined things. Parents the reader does not look at are left out.
SET session_replication_role = replica;

INSERT INTO "Document" (id, name, owner, "deletedAt") VALUES
    ('task', 'Draw the page', 'macro|first@test.com', NULL),
    ('note', 'Launch plan', 'macro|first@test.com', NULL),
    ('gone', 'Deleted note', 'macro|first@test.com', '2027-01-05'),
    ('bot-note', 'Written by a bot', 'macro|first@test.com', NULL);
INSERT INTO document_sub_type (document_id, sub_type) VALUES ('task', 'task');

INSERT INTO activity_events
    (id, actor_id, subject_id, action, entity_type, entity_id, occurred_at, agent_correlation_id)
SELECT
    md5(number::TEXT)::UUID, actor, actor, action, kind, entity, at::TIMESTAMPTZ,
    CASE WHEN by_agent THEN md5('agent')::UUID END
FROM (VALUES
    (1, 'macro|first@test.com', 'created', 'document', 'task', '2027-01-05T06:12:00Z', FALSE),
    (2, 'macro|first@test.com', 'commented', 'document', 'task', '2027-01-05T15:40:00Z', FALSE),
    (3, 'macro|first@test.com', 'edited', 'document', 'note', '2027-01-05T10:00:00Z', FALSE),
    (4, 'macro|first@test.com', 'edited', 'document', 'gone', '2027-01-05T10:00:00Z', FALSE),
    (5, 'macro|first@test.com', 'edited', 'document', 'bot-note', '2027-01-05T23:00:00Z', TRUE),
    (6, 'macro|first@test.com', 'opened', 'document', 'bot-note', '2027-01-05T22:00:00Z', FALSE),
    (7, 'macro|second@test.com', 'edited', 'document', 'bot-note', '2027-01-05T10:00:00Z', FALSE),
    (8, 'macro|first@test.com', 'edited', 'document', 'note', '2027-01-01T10:00:00Z', FALSE),
    (9, 'macro|first@test.com', 'created', 'agent_session', '00000000-0000-7000-8000-0000000000a1', '2027-01-05T09:00:00Z', FALSE),
    (10, 'macro|first@test.com', 'messaged', 'chat', 'chat', '2027-01-05T08:00:00Z', FALSE),
    (11, 'macro|first@test.com', 'messaged', 'channel', '00000000-0000-7000-8000-0000000000c1', '2027-01-05T08:00:00Z', FALSE),
    (12, 'macro|first@test.com', 'messaged', 'channel', '00000000-0000-7000-8000-0000000000c2', '2027-01-05T08:30:00Z', FALSE)
) AS event (number, actor, action, kind, entity, at, by_agent);

INSERT INTO time_entry (id, task_id, user_id, entry_date, minutes, source, created_at)
SELECT md5('time' || person)::UUID, 'task', person, '2027-01-05', 95, 'manual', '2027-01-05T16:00:00Z'
FROM unnest(ARRAY['macro|first@test.com', 'macro|second@test.com']) person;

INSERT INTO calendar_events
    (id, owner_id, source_link_id, ical_uid, title, visibility, recurrence_lines, starts_at, ends_at, canonical_source_kind)
SELECT
    md5(title)::UUID, owner, md5('link')::UUID, title, title, visibility, recurrence,
    '2027-01-05T12:00:00Z', '2027-01-05T12:30:00Z', 'google'
FROM (VALUES
    ('Planning', 'macro|first@test.com', 'default', ARRAY['RRULE:FREQ=WEEKLY']),
    ('Secret', 'macro|first@test.com', 'private', '{}'),
    ('Declined', 'macro|first@test.com', 'default', '{}'),
    ('Of another', 'macro|second@test.com', 'default', '{}')
) AS event (title, owner, visibility, recurrence);
INSERT INTO calendar_event_occurrences (event_id, owner_id, occurrence_key, starts_at, ends_at)
SELECT id, owner_id, 'once', starts_at, ends_at FROM calendar_events;
INSERT INTO calendar_event_attendees (event_id, email, is_self, response_status)
VALUES
    (md5('Declined')::UUID, 'first@test.com', TRUE, 'declined'),
    (md5('Planning')::UUID, 'second@test.com', FALSE, 'declined');

INSERT INTO agent_session (id, owner_id, bot_id, model, harness, workspace, for_warming, name)
VALUES ('00000000-0000-7000-8000-0000000000a1', 'macro|first@test.com', md5('bot')::UUID,
    'test', 'macrod', '/workspace', FALSE, 'Fix the build');
INSERT INTO "Chat" (id, "userId", name) VALUES ('chat', 'macro|first@test.com', 'Names for a bicycle');

INSERT INTO github_links (id, rox_id, fusionauth_user_id, github_username, github_user_id)
VALUES (md5('github')::UUID, 'macro|first@test.com', md5('login')::UUID, 'first', '1');
INSERT INTO github_pull_request
    (github_key, number, owner, repo, title, status, author_github_user_id, github_updated_at)
VALUES
    ('acme/app/1', 1, 'acme', 'app', 'Faster start', 'merged', '1', '2027-01-05T11:00:00Z'),
    ('acme/app/2', 2, 'acme', 'app', 'By another', 'open', '2', '2027-01-05T11:00:00Z');

INSERT INTO comms_channels (id, name, channel_type, owner_id) VALUES
    ('00000000-0000-7000-8000-0000000000c1', 'design', 'private', 'macro|first@test.com'),
    ('00000000-0000-7000-8000-0000000000c2', NULL, 'direct_message', 'macro|first@test.com');
INSERT INTO comms_messages
    (id, sender_id, content, parent_entity_type, parent_entity_id, created_at, deleted_at, triggered_by_user_id)
SELECT
    md5(content)::UUID, sender, content, 'channel', channel, '2027-01-05T08:00:00Z'::TIMESTAMPTZ,
    CASE WHEN deleted THEN '2027-01-05T09:00:00'::TIMESTAMP END, triggered
FROM (VALUES
    ('the circle is ready', 'macro|first@test.com', '00000000-0000-7000-8000-0000000000c1', FALSE, NULL),
    ('call me after six', 'macro|first@test.com', '00000000-0000-7000-8000-0000000000c2', FALSE, NULL),
    ('from another person', 'macro|second@test.com', '00000000-0000-7000-8000-0000000000c1', FALSE, NULL),
    ('taken back', 'macro|first@test.com', '00000000-0000-7000-8000-0000000000c1', TRUE, NULL),
    ('sent by a bot', 'macro|first@test.com', '00000000-0000-7000-8000-0000000000c1', FALSE, 'macro|first@test.com')
) AS message (content, sender, channel, deleted, triggered);

SET session_replication_role = DEFAULT;
