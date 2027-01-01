-- Which agent program an agent bound to a machine runs, as its sessions announce
-- it. Null until such a session has run: the machine itself only reports its
-- bridge, so nothing can be backfilled without reading every session's log.
ALTER TABLE agent_configs
    ADD COLUMN program TEXT;

COMMENT ON COLUMN agent_configs.program IS
    'The agent program last announced by a session of this agent on the machine in harness_id, for example claude-code or codex. Null when not known yet. Cleared when the agent moves to another machine.';
