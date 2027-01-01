# gitlab

A person's own GitLab account, connected with a `read_api` access token they
made: `https://gitlab.com` or a company's own. Reads the open merge requests and
issues they have a part in; writes nothing. Layers: [`core`](core/AGENTS.md),
[`outbound`](outbound/AGENTS.md). HTTP routes: `/gitlab` in
`services/authentication_service/src/api/gitlab.rs`.

## Checks

- `just rust-test -p gitlab_core -p gitlab_outbound` (DB tests; `SQLX_OFFLINE` unset).

## Gotchas

- The host is whatever its user typed. `GitlabHost` takes public `https` origins
  only, and `PublicOnly` in `outbound/src/api.rs` refuses private addresses when
  the connection opens. Keep both, no redirects, no proxy and the answer limit.
- The token's KMS context binds the person and the host (`outbound/src/kms.rs`,
  pinned by its test): a changed context makes stored tokens unreadable.
- Connecting asks GitLab first and stores after, so a mistyped token never
  replaces a working one. Disconnecting does not revoke the token in GitLab.
- Statuses stay text in `outbound/src/api/wire.rs`: GitLab adds new ones, and an
  unknown one must not lose the list. `approved` is also true where no approval
  is required, so it counts only with an approver.
- GitLab.com limits a query's complexity (250 signed in). Measure a changed
  `merge_requests.graphql` with `queryComplexity { score limit }`.
- Never log a provider's answer or the token.
