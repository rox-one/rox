# sync_service_client

HTTP client for the deployed sync service (`services/sync_service`, a
Cloudflare Durable Object): document CRUD, state, surfaces and wakeups, one
module per endpoint. A new endpoint needs its matching handler in
`services/sync_service`.

- The client trusts the generated checkout-local CA only for
  `https://localhost(:port)`, so local HTTPS stacks work without a public cert.
- `document_state::update_import_links` is the internal compare-and-swap for
  the active Notion import: it takes a signed owner token and the inspected
  revision. Ordinary callers use `update_document`.
- `document_state::current_state` (state-only `/snapshot`, 256 MiB cap) and
  `version` serve server readers and answer `None` without a room, as does
  `get_raw::find_raw`, the content as JSON.
