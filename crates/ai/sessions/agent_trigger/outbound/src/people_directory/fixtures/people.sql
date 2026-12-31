INSERT INTO rox_user (id, username, email, stripe_customer_id) VALUES
    ('00000000-0000-7000-8000-000000000001', 'julia@example.com', 'julia@example.com', 'stripe_julia'),
    ('00000000-0000-7000-8000-000000000002', 'teo@example.com', 'teo@example.com', 'stripe_teo'),
    ('00000000-0000-7000-8000-000000000003', 'nameless@example.com', 'nameless@example.com', 'stripe_nameless');

INSERT INTO "User" (id, email, rox_user_id) VALUES
    ('macro|julia@example.com', 'julia@example.com', '00000000-0000-7000-8000-000000000001'),
    ('macro|teo@example.com', 'teo@example.com', '00000000-0000-7000-8000-000000000002'),
    ('macro|nameless@example.com', 'nameless@example.com', '00000000-0000-7000-8000-000000000003');

-- Teo never set a last name; the nameless user never set either.
INSERT INTO rox_user_info (rox_user_id, first_name, last_name) VALUES
    ('00000000-0000-7000-8000-000000000001', 'Julia', 'Rivera'),
    ('00000000-0000-7000-8000-000000000002', 'Teo', 'N/A');

-- Julia and one nameless person have handles; Teo has none.
INSERT INTO rox_user (id, username, email, stripe_customer_id) VALUES
    ('00000000-0000-7000-8000-000000000004', 'handle-only@example.com', 'handle-only@example.com', 'stripe_handle_only');
INSERT INTO "User" (id, email, rox_user_id) VALUES
    ('macro|handle-only@example.com', 'handle-only@example.com', '00000000-0000-7000-8000-000000000004');
INSERT INTO accounts (id) VALUES
    ('00000000-0000-7000-8000-0000000000a1'),
    ('00000000-0000-7000-8000-0000000000a4');
INSERT INTO account_user_links (account_id, user_profile_id, is_primary) VALUES
    ('00000000-0000-7000-8000-0000000000a1', 'macro|julia@example.com', TRUE),
    ('00000000-0000-7000-8000-0000000000a4', 'macro|handle-only@example.com', TRUE);
INSERT INTO handles (normalized, owner_kind, account_id, state) VALUES
    ('julia_r', 'account', '00000000-0000-7000-8000-0000000000a1', 'active'),
    ('just_handle', 'account', '00000000-0000-7000-8000-0000000000a4', 'active');
