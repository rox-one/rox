# local_services

The services of a RoxD installation on a person's computer: which exist, what
they need, which modules are loaded, their addresses, links and status. Driven
by `roxd local` ([`roxd/cli`](../roxd/AGENTS.md)); design, JSON format and
measurements in [`docs/design/roxd-local-install.md`](../../../docs/design/roxd-local-install.md).

- `core/` (`local_services_core`): no I/O. `catalog` is the one list of
  services and modules.
- `outbound/` (`local_services_outbound`): files under `~/.macrod` and Docker
  Compose.

## Gotchas

- `needs`, `starts_with` and `uses` in `catalog.rs` were measured by stopping
  each service. Measure again before changing one, and change the design's
  table with it.
- `starts_with` is not `needs`: the service must answer during the start only.
- The status JSON, `rox:///services` links, service and module names are read
  by other programs. Add fields; raise `schema` for anything else.
- A link never changes anything without `--confirmed`.
- Never edit the hosts file, trust a certificate or remove a volume from here.
- Every `docker compose` call names the installation's own project and passes
  `--no-deps`, or Compose starts modules the person did not choose.
- LocalStack forgets queues, bucket settings and keys whenever it stops.
  `outbound/src/queues.py` puts them back before it counts as healthy. It keeps
  the encryption keys in LocalStack's own volume and never makes a new key over
  a damaged file: credentials sealed with the old one could not be opened.
  Which ones exist comes from the launcher (`cargo x local-resources`).
- `load search` ends with a request to index what was written before; the
  indexer itself hears only of later changes.
- After a Wrangler update repeat a cold start without the internet
  (`WRANGLER_OFFLINE`).
- The storage mode belongs to an account, not to the computer: do not read it.
- A set to install is made by `cargo x local-bundle`
  (`tooling/xtask/crates/xtask_local/src/local/roxd_set.rs`). A container added
  to the catalog has to be in the local stack's Compose files as well.
- `install` and `uninstall` never touch volumes or existing secrets: either one
  is useless without the other.
- The networks of a set are `internal`. A container that needs the internet for
  a person's own keys belongs in `connections`, one that always needs it in
  `FETCHERS` of the set's builder.
