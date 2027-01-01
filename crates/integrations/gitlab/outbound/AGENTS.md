# gitlab_outbound

The adapters behind the core's ports. Family guide: [`gitlab`](../AGENTS.md).

## Map

- `api`: GitLab over HTTP (GraphQL for merge requests, REST for the rest);
  `api/wire.rs` holds its answers and what they mean.
- `kms`: sealing a token with `rox_kms`.
- `pg`: the `gitlab_connections` table, one row per person.
