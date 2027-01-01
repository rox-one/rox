-- A profile that reads tasks and mail and has learned from both.
INSERT INTO person_profile (user_id, time_zone, language, next_read_at)
VALUES ('macro|first@test.com', 'Europe/Moscow', 'ru', '2099-01-01');

INSERT INTO person_profile_source (user_id, source, read_through)
VALUES
    ('macro|first@test.com', 'tasks', '2027-01-01'),
    ('macro|first@test.com', 'mail', '2027-01-01');

INSERT INTO person_profile_fact (id, user_id, topic, text, status, confidence, sources)
VALUES
    ('00000000-0000-7000-8000-000000000001', 'macro|first@test.com', 'voiceTone', 'from mail', 'guess', 60, '{mail}'),
    ('00000000-0000-7000-8000-000000000002', 'macro|first@test.com', 'workRole', 'from both', 'guess', 70, '{tasks,mail}'),
    ('00000000-0000-7000-8000-000000000003', 'macro|first@test.com', 'rulesNever', 'agreed', 'confirmed', 100, '{mail,person}'),
    ('00000000-0000-7000-8000-000000000004', 'macro|first@test.com', 'unknownLater', 'newer', 'guess', 50, '{tasks}');

INSERT INTO person_profile_evidence (id, fact_id, source, text, observed_at)
VALUES
    ('00000000-0000-7000-8000-000000000011', '00000000-0000-7000-8000-000000000002', 'mail', 'a letter', '2026-12-30'),
    ('00000000-0000-7000-8000-000000000012', '00000000-0000-7000-8000-000000000002', 'tasks', 'a task', '2026-12-31');

INSERT INTO person_profile_history (id, fact_id, change, confidence, changed_at)
VALUES ('00000000-0000-7000-8000-000000000021', '00000000-0000-7000-8000-000000000002', 'noticed', 70, '2026-12-31');

INSERT INTO person_profile_prediction
    (id, user_id, fact_id, text, made_at, due_at, outcome, outcome_text, outcome_source, checked_at)
VALUES
    ('00000000-0000-7000-8000-000000000031', 'macro|first@test.com', '00000000-0000-7000-8000-000000000002',
        'missed', '2026-12-30', '2026-12-31', 'miss', 'a letter says otherwise', 'mail', '2026-12-31'),
    ('00000000-0000-7000-8000-000000000032', 'macro|first@test.com', '00000000-0000-7000-8000-000000000002',
        'still open', '2026-12-31', '2027-01-05', 'open', NULL, NULL, NULL);
