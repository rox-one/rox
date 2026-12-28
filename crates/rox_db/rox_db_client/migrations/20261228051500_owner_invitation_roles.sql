SET LOCAL lock_timeout = '3s';

-- What an invited person becomes once their address is confirmed: their role in
-- the invitation's team, and whether they may open the owner console. Older
-- servers ignore both columns and keep adding plain members.
ALTER TABLE owner_invitations
    ADD COLUMN team_role text NOT NULL DEFAULT 'member' CHECK (team_role IN ('member', 'admin')),
    ADD COLUMN platform_admin boolean NOT NULL DEFAULT false;
