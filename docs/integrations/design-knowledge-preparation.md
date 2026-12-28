# Figma and Tana integration preparation

Status: 2026-12-28. Provider documentation and ROX source checked.
This is a preparation slice, not a released connection or successful vendor
authentication. No account, secret, OAuth app, catalog row or production data
is created or modified by this change.

## Decision and existing ROX paths

ROX already has a per-account MCP URL flow (Settings → Integrations → add
custom MCP server, OAuth). See
[CustomSource](../../crates/integrations/sources/source_custom/AGENTS.md),
[OAuth implementation](../../crates/integrations/integrations/outbound/src/mcp_servers/oauth.rs)
and [the catalog runbook](../runbooks/connector-catalog.md).
Its client supports dynamic registration and OAuth client metadata documents
when the authorization server supports them. These capabilities are not
proof that a specific vendor will accept ROX's OAuth identity.

Do not insert healthy catalog rows for these providers just from a known
URL. The built-in catalog and custom-MCP connection ownership are distinct.
The existing Figma entry was removed from the native overlay because the
vendor refused the client (see
[the overlay regression](../../crates/integrations/integrations/outbound/src/overlays/test.rs)).
The historical Pipedream metadata is not evidence that the retired serving
source still works. A separate connector registry is not inspected here;
no commitment about its deployed provider availability is made.

| Product | Candidate | Gate |
| --- | --- | --- |
| Figma design context via MCP | `https://mcp.figma.com/mcp` | Figma-listed MCP client; ROX known refusal, waitlist/approval required before pilot |
| Figma selected file metadata via REST | `GET https://api.figma.com/v1/files/:key/meta` | ROX REST source, owner-bound OAuth grant, registered/published app |
| Tana (new product, meetings/docs/tasks) | `https://home.tana.inc/mcp` | Custom MCP user OAuth test, vendor account access |
| Tana Outliner (graph) | `https://app.tana.inc/mcp` | Separate custom MCP user OAuth test; hosted beta requires paid Outliner plan |

## Figma

**MCP and REST are separate authentication protocols.** Figma's MCP server
handles MCP authorization independently; a REST access token or REST app
scope is not a workaround for its client catalog. Official
[MCP setup](https://developers.figma.com/docs/figma-mcp-server/remote-server-installation/)
and [scope/client eligibility](https://developers.figma.com/docs/rest-api/scopes/)
describe client admission. Do not retry the old native overlay or
claim that an arbitrary custom MCP URL can bypass admission.

MCP limits depend on plan and seat; for example, the published View/Collab
read allowance is up to 20 monthly calls, while paid Full/Dev allowances
differ. Some creation tools consume AI or Weave credits; keep them out of
the pilot. Check [current limits](https://developers.figma.com/docs/figma-mcp-server/rate-limits-access/)
before acceptance.

For a real REST pilot, this PR adds a bounded fixed-origin transport to
`integrations_outbound::figma_files`. It reads metadata for a single
explicit file key, checks response size and status, projects only name,
version and editor type, never follows redirects and doesn't expose itself
as a connector. OAuth Bearer authentication is passed by the caller.
It does not implement credential enrollment, refresh, writes, a team
crawler or fetching a thumbnail URL. Figma's
[file endpoints](https://developers.figma.com/docs/rest-api/file-endpoints/)
specifies `file_metadata:read` for this endpoint. For a later design
document read, the distinct `file_content:read` scope and Tier 1 endpoint
require separate consent and capacity assessment; no legacy `file_read`
scope or extra write scopes.

A production REST source must use the existing integration-source lifecycle:
authenticated owner, one-use account-bound OAuth state, server-side code
exchange, encrypted per-user credentials, refresh rotation, expiry/revocation,
disable/remove and account deletion, audit/actor context. No global
personal or plan access token. Scope is not a substitute for file ACLs.
No raw provider content, OAuth code, bearer, URLs, or user identity in
errors or logs. Honor 429/Retry-After with a bounded policy; the transport
returns the delay if numeric and does not retry automatically.

**Owner actions (when separately approved):** decide whether to request
MCP client admission, or pilot REST. For REST, choose an owner/team, register
the dedicated Figma OAuth app, configure the exact ROX dev callback after
the source exists, declare only `file_metadata:read` and publish privately
for the owning team or publicly after Figma review. Confirm the plan/seat
and one non-sensitive test file. Keep its credentials in the existing
secret system; do not send them in chat or commit them. Figma documents
the [private/public publishing distinction and code/refresh exchange](https://developers.figma.com/docs/rest-api/oauth-apps/).
A private publication is not public rollout. Rate limits vary by seat,
endpoint tier, and resource plan ([REST limits](https://developers.figma.com/docs/rest-api/rate-limits/)).

Before catalog changes, verify with an isolated account: successful OAuth
callback and file read, 403/404 for unauthorized resource, 429 behavior,
expiry/refresh, cross-account refusal, disconnect, deletion and no leakage.
No vendor action is needed to review this PR.

## Tana

Ask the user which Tana product they use. The
[new Tana MCP docs](https://tana.inc/learn/features/mcp) distinguish
`home.tana.inc` and the [Outliner docs](https://outliner.tana.inc/learn/features/local-api-mcp)
specify `app.tana.inc` for its hosted server. Outliner desktop also has
a local API/MCP at `http://localhost:8262/mcp` with local docs/OpenAPI.
Do not expose a user's desktop localhost API to the public internet or
send its token to the ROX backend; localhost from a hosted ROX server isn't
the user's desktop. Outliner's separate [Input API](https://outliner.tana.inc/learn/features/input-api)
is a per-workspace-token **write-only** ingestion API, not a cloud read API.
No REST endpoints for listing/reading cloud data are assumed here.

**Owner actions (when separately approved):** choose the corresponding
product and a test account/space with synthetic notes. For Outliner verify
the account already has the paid hosted MCP beta access. In ROX add the
appropriate custom URL above, use OAuth (no API key), and complete the
vendor sign-in yourself. The MCP client registration style and accepted
scopes must be determined at discovery/login, not invented or copied from
other providers. If ROX's client metadata or DCR is rejected, record the
diagnostic status without logging credentials; stop, don't weaken OAuth.
Do not register an unsupported custom provider.

After connection, inspect `tools/list` (the provider's runtime list is
authoritative), use only one targeted read: new Tana `searchItems` and
`readItems` on a synthetic doc; Outliner a schema-advertised search/read
on a synthetic node. Avoid calendars, private meetings, transcripts, write,
delete, sharing or proposal approval. New Tana distinguishes proposals from
immediately applied small changes; a vendor proposal mechanism does not
replace ROX authorization. Use a second account to verify isolation, then
disconnect and verify loss of ROX access (local removal alone does not
prove vendor-side token revocation). No plan purchase or OAuth sign-in has
been performed.

The added synthetic CustomSource test uses the two published hosted URLs,
owner-scoped fake grants, OAuth callback routing, and removal. It establishes
local separation, not a live vendor contract, token exchange or tool list.

## Verification entry points

```bash
cargo test -p integrations_outbound --lib figma_files
cargo test -p source_custom --lib tana_hosted_products_keep_distinct_custom_oauth_connections
```

These focused Rust tests need the normal ROX toolchain/dependencies; the
vendor endpoints are not contacted. Runtime acceptance and serving/catalog
changes remain gated on the owner actions and tests above.
