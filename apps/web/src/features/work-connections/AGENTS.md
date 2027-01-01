# work-connections

One reading of what a person connected (their agents, GitHub, GitLab) and what
waits there. Home and the connection screens read these hooks; neither queries
the sources itself.

- `useWorkConnections()`: the state of each connection.
- `useWorkOverview()`: agents, sessions, pull requests, issues, one ordered
  `feed`, and a status per source.
- `useOpenConnect()`: opens the screen that makes a connection.

## Gotchas

- `unknown` never means `not_connected`: it is a missing answer, or a paired
  machine, which does not say which agent program it runs. Never guess Claude
  Code from a machine.
- The feed order lives in `core/work-feed.ts`. Session standings come from
  Home's `sessionStanding`, so the lists agree.
- `conflicts: false` does not mean mergeable: branch protection is not read.
- A failed source keeps its own `error`; it never empties the others.

## Checks

`just apps/web/test src/features/work-connections`
