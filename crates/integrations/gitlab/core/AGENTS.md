# gitlab_core

The domain: the connection, its work, and the service that reads it. No I/O.
Family guide: [`gitlab`](../AGENTS.md).

## Map

- `models`: `GitlabHost` and `GitlabToken` (checked at parse), the connection,
  merge requests, issues and `GitlabError`.
- `ports`: storage, token encryption and GitLab's API.
- `service`: `GitlabService`: connect, disconnect and read, for the person asking.
