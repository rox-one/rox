# Communications connector preparation

Source review and public vendor documentation, 2026-12-28. This is a
preparation checklist, not evidence that any production connection serves.

## Choose a surface first

Agent tools and external chat are different products in this repository. Agent
connections use the [connector catalog](../runbooks/connector-catalog.md) with
per-user source credentials. External chat uses [messenger bots](../runbooks/messenger-bots.md)
in document storage with owner-bound keys, adopted chats, a durable send queue
and polling workers. A provider present on one surface is not automatically
available on the other.

| Provider | Current repository evidence | Initial scope |
| --- | --- | --- |
| Slack | Existing Composio `slackbot` serving catalog row; dedicated Slack import and channel UI. | Reuse that connection; validate identity only in a test workspace. |
| VK Teams | Existing `messenger_bot_outbound::vk_teams` adapter, DSS composition, KMS, wire tests and configuration gate. | Existing external chat bot in one test chat. Do not duplicate the adapter. |
| Mattermost | New unregistered `MattermostPreflight` in the messenger outbound crate. | Check a dedicated ordinary bot and one explicitly selected active team channel; no posts/events. |
| Microsoft Teams | No dedicated Teams messaging adapter identified in the main repository; Microsoft's Office file integrations are not Teams chat grants. | Workflows notification or an explicitly installed Teams app, depending on required behavior. Graph sign-in is separate. |

No new catalog row or production setting is part of this preparation. A
serving row in source code does not establish that production credentials,
subscription, or vendor consent exist.

## Slack: extend the existing integration, not the catalog

The source of truth is the [current catalog runbook](../runbooks/connector-catalog.md)
and migrations `20261211175234_catalog_composio_serves_only_slack` and
`20261211193951_catalog_composio_slack_is_slackbot`. Archive import
(`crates/comms/slack_integration`) is distinct from live agent calls.

Owner/admin actions, in a disposable workspace:

1. Approve the existing Slack app/source if workspace policy requires it; use
   the existing connection UI and verify the actual granted scope list.
2. Check identity via the existing source's supported equivalent of
   [auth.test](https://docs.slack.dev/reference/methods/auth.test/); the method
   itself needs no additional scope. Require a successful envelope, expected
   workspace and expected bot identity. No bulk import, message fetch or send.
3. Invite the app only to a disposable selected channel if later interaction
   is approved. Verify channel membership, token revocation/disconnect,
   wrong-workspace rejection, and no access from another Rox owner.
4. Only after a separately approved send feature, evaluate `chat:write` for
   the selected conversation; do not ask for `chat:write.public`, broad
   history/search, or administrative scopes. Vendor scopes and the Rox
   channel allowlist are both required, not interchangeable.

Official references: [OAuth installation](https://docs.slack.dev/authentication/installing-with-oauth/),
[chat.postMessage](https://docs.slack.dev/reference/methods/chat.postMessage/).
The existing Composio toolset's exact grants and available identity method
must be confirmed in the authorized source; no new native Slack app is needed
for this check.

## VK Teams: existing external chat integration

This is the corporate VK WorkSpace messenger, not the VK social network's
Messages API, VK ID OAuth, or Microsoft Teams. The existing transport uses
`/bot/v1/self/get` for bot identity, `events/get` for long polling and
`messages/sendText` for bot sends. It has no history replay path.
The upstream [Bot API specification](https://teams.vk.com/botapi/) could not
be loaded during research; the vendor's
[on-premises integration instructions](https://biz.mail.ru/docs/on-premises/vk-teams/mail-integration/vk-teams-workspace-integration.pdf)
confirm the Metabot and per-installation bot API/token model. Exact behavior
must be confirmed against the installation and its version.

Owner/admin actions, only on a test environment:

1. Confirm SaaS versus on-premises edition, actual public HTTPS Bot API
   origin/path and that the organization permits outbound access from Rox.
   For a private-only server, stop: the existing egress guard intentionally
   denies private addresses; do not disable it.
2. Create a dedicated test bot using the tenant's approved Metabot workflow.
   Do not grant first-contact or administrative/mass-send privileges. Add it
   to one test chat only. Do not reuse a bot another program is polling.
3. A service operator confirms the test deployment has the messenger bot
   release, migrated DB and owner-bound KMS key, and then separately approves
   `MESSENGER_BOT_PROVIDERS=vk_teams` alongside any existing enabled providers.
   See the runbook for KMS, rollback compatibility and stopping workers; no
   production config or key changes are made here.
4. Enter the test server/token in the existing messenger UI. Identity
   validation is via `self/get`. A separately approved synthetic event may
   then verify the chat is adopted, stored once and visible only to authorized
   owners; do not use history scans or unsolicited messages. If testing send is
   authorized, send a single unmistakable fixture text to the selected chat.
5. Disconnect, confirm no more reads, and revoke the test token in VK Teams.
   Local deletion is not vendor revocation. Never log query strings: the
   existing API includes a token in the URL.

## Mattermost: pilot only

For a personal **agent tool** connection, investigate the existing custom MCP
source first. The vendor documents an optional
[external MCP HTTP endpoint](https://docs.mattermost.com/agents/docs/mcp_integrations#external-client-endpoint)
that can authenticate as the requesting user. Confirm installed version,
license, tenant policy and permitted tool list; the endpoint does not enforce
Rox's user approvals. Do not enable all MCP tools or share a service token.

For **external chat** by a dedicated bot, the outbound crate adds a
read-only preflight, using the existing `PublicWeb` HTTPS/public-address
guard, no redirects and sanitized request errors. It reads `users/me`,
the bot's membership of the caller-supplied channel and the channel metadata.
It rejects non-bot, nonordinary system roles, channel admin, archived or
non-team channels, and mismatched IDs. This is necessary but not sufficient
to prove least privilege: custom permission schemes, other memberships,
server trust and current Rox ownership still need review.

Admin actions:

1. Confirm the Mattermost deployment and public HTTPS site URL (including a
   deployment subpath if applicable). Do not use a private URL or a
   certificate-verification bypass.
2. In System Console > Integrations > Bot Accounts, confirm creation is
   allowed. A system administrator can create a dedicated Member bot and
   token via Integrations > Bot Accounts. Disable the optional all-channel
   posting privileges; no system, team or channel admin role. Use a short
   token lifetime where supported.
3. Add it only to an isolated test team and selected test channel. Obtain that
   channel's ID. Avoid personal tokens and primary account passwords.
4. Run the preflight against an approved test environment once a real
   enrollment entry point exists. On success it returns only API origin,
   bot ID and channel ID, not the token or channel content. On permission
   failure do not widen the role automatically. Disconnect/revoke after
   acceptance testing.

Implementation still required: owner-bound sealed credential enrollment,
stable source IDs, per-channel allowlist and revalidation, chat provider/UI
composition, and a durable event ingestion/reconciliation model. Mattermost
uses [WebSocket events](https://docs.mattermost.com/api/reference/mattermost-api#websocket),
not the existing acknowledged poll cursor. Do not fake a successful poll or
silently start fetching everyone else's history. Implement gap/reconnect,
deduplication and permission-loss cases before enabling any worker or serving
row. The preflight does not create a connection, send/read posts or persist
anything. The wiremock tests exercise HTTP contracts against a synthetic
server; no vendor account is needed. Use the repository's Rust test recipe:
`just rust-test -p messenger_bot_outbound mattermost` (the full messenger
crate has database tests as described in its guide; filter to Mattermost).

See also [bot accounts](https://docs.mattermost.com/developers/integrate/reference/bot-accounts),
[API users](https://docs.mattermost.com/api/reference/users),
[channel membership](https://docs.mattermost.com/api/reference/get-channel-member),
[channel metadata](https://docs.mattermost.com/api/reference/get-channel), and
[OAuth](https://developers.mattermost.com/integrate/apps/authentication/oauth2/).
OAuth grants act as the authorizing user, unlike bot token enrollment. Do not
substitute one for the other.

## Microsoft Teams: select the correct mode

There is no general-purpose app-only Graph message-sender for ordinary
messages. The official v1.0 [channel send](https://learn.microsoft.com/en-us/graph/api/channel-post-messages)
and [chat send](https://learn.microsoft.com/en-us/graph/api/chat-post-messages)
references distinguish delegated `ChannelMessage.Send` and
`ChatMessage.Send` from the application migration permission
`Teamwork.Migrate.All`. Do not use migration to send routine messages. A
normal personal Microsoft account is not supported by these endpoints.

Options, which must not be conflated:

- **Graph delegated user:** a test-tenant admin reviews a distinct Entra app
  registration (or the existing app if it already supports Teams), approved
  redirect URI and minimal delegated permissions. Follow [Microsoft's authorization-code flow](https://learn.microsoft.com/en-us/entra/identity-platform/v2-oauth2-auth-code-flow). OAuth authorization-code
  flow with PKCE and bound state; bind tenant and subject to the Rox owner,
  validate issuer/audience, encrypted tokens and revocation. Only basic
  identity (`User.Read` when needed) for the initial sign-in proof; do not
  add tenant-wide read, `Group.ReadWrite.All` or send permissions before a
  defined pilot. A valid identity token does not establish Teams access.
- **Installed Teams agent/bot:** register and package a test app in the
  organization's app catalog, have the admin/owner approve installation in one
  test context, retain the server-validated tenant/conversation identity and use
  the bot's supported messaging API. It is not a Graph user token or a generic
  webhook. Proactive sending requires access and installation; no mass install,
  new arbitrary channels or chats, or tenant-wide discovery. See
  [proactive messaging](https://learn.microsoft.com/en-us/microsoftteams/platform/bots/how-to/conversations/send-proactive-messages)
  and [resource-specific consent](https://learn.microsoft.com/en-us/microsoftteams/platform/graph-api/rsc/resource-specific-consent).
  RSC can constrain supported operations to installed resources, but verify
  the exact endpoint and permission; do not assume every RSC permission
  enables Graph chat send.
- **Notification-only Workflows webhook:** the vendor says connector-based
  Office 365 webhooks retired May 2026. A tenant owner creates a Workflows
  trigger in one test channel, selects its authentication option and names a
  co-owner to prevent orphaning. URL/credentials are secrets; do not paste
  them in chat or logs. This is delivery to one configured destination, not
  chat read, import, identity OAuth or bot event ingestion. An accepted HTTP
  request is not proof of a delivered Teams message. See
  [current workflow webhook documentation](https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-incoming-webhook).

The enrollment modes are mutually distinct. Do not expose a Teams connector
before one is chosen, implementation and tenant policy verified, and scoped
test-tenant acceptance completed. No webhook or Graph request is part of
this preparation.

## Acceptance boundary

All pilots require test-only accounts, explicit single destination and
credentials held only in approved secret storage. Verify wrong credentials,
wrong tenant/owner, nonmember/removed membership, revocation, redaction,
timeout/rate limiting, and retry behavior before any serving change. Report
the actual executed checks; code or mock responses do not prove live vendor
connectivity. No production service, secret, catalog row, webhook or account
has been created or changed by this preparation.
