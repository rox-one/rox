# work-connections

One reading of what a person connected (their agents, GitHub, GitLab) and what
waits there. Home and the connection screens read these hooks; neither queries
the sources itself.

- `useWorkConnections()`: the state of each connection.
- `useWorkOverview()`: agents, sessions, pull requests, issues, one ordered
  `feed`, and a status per source.
- `useOpenConnect()`: opens one connection's screen in Settings.
- `views/WorkConnectionsView`: Settings → Integrations → Agents and code, the
  list and the screen of each connection. `context/opened-connection` says which
  one is open.

## Gotchas

- `unknown` never means `not_connected`: it is a missing answer, or a paired
  machine none of whose sessions has named its agent yet. The name comes from
  `agent_programs` of the machine, kept per agent. Never guess Claude Code from
  a machine.
- The feed order lives in `core/work-feed.ts`. Session standings come from
  Home's `sessionStanding`, so the lists agree.
- `conflicts: false` does not mean mergeable: branch protection is not read.
- A failed source keeps its own `error`; it never empties the others. Pull
  requests and issues join GitHub and GitLab: with status `error` the list can
  still hold the other host's items, so show both.
- GitLab is read live with the person's own read-only token; it sends no events,
  so its lists refresh on a timer. A refused token turns the connection to
  `attention`, never to `not_connected`.
- Each connection reuses the existing flow (pairing, Cursor key, Codex sign-in,
  the GitHub App); only the GitLab form lives here.

## Checks

`just apps/web/test src/features/work-connections`
