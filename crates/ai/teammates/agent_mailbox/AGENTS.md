# agent_mailbox

Each agent teammate's own inbox at a provider (DeadSimple, `MailProvider`
port), hosted by email_service and provisioned and released by
authentication_service. Design: [agent mailboxes](../../../../docs/design/agent-mailboxes.md).

## Checks
- `just rust-test -p 'agent_mailbox_*' --all-features` (migrated DB).

## Gotchas
- An agent reaches only its own mailbox: routes and tools use the caller's row
  and never take a mailbox id. The one other way in, team admins' read-only
  gRPC reads, never creates a mailbox. Check the mailbox the provider reports
  for every message: the one server key reads any mailbox.
- Mail is untrusted: read only ids from the webhook body and read the message
  back; nothing from mail enters an event or a wake text, and
  `arrivals::screen` runs before any model. It never authorizes anything.
- The agent hears of mail only from the `mail.received` event `PgArrivalOutbox`
  emits before the row, in its transaction: the head row lock orders event ids
  by commit. The relay only publishes Kafka.
- Automated mail wakes the agent only from a domain it expects
  (`src/domain/expectations.rs`); high-risk mail never does.
- The raw HTML body is `serde(skip)` and never reaches the agent; only the
  admins' one-message read carries it, sanitized.
- HTML-only mail (most sign-ups) has no text part: every provider read goes
  through `MailMessage::readable`, which fills a blank text body from the HTML.
- One provider account serves every environment: mailboxes are tagged
  `macro-env:<environment>`; a webhook for a mailbox not in this database gets
  `204`, unread.
- Creates use the row's `create_key` as idempotency key and record the mailbox
  at once; release deletes only an unchanged row (`delete_unchanged`).
  Keep both halves. Derive provider keys with `provider_key`, never raw.
- A send past a cap queues; check `send_by_key` before counting or sending, so
  a retry finds a send that went out. `mail.changed` is a hint: never retry or
  fail a write on it.
- Provider `401`/`402`/`403` is `KeyRefused`. `ADDRESS_TAKEN_CODES` takes only
  codes confirmed live; other conflicts retry under the same key.
- Display names (the From phrase) pass an allowlist in NFKC form.
- Rollout is the creator's `enable-agent-teammates`; release is never gated.
- A revoked address (`revoked_at`) is enforced by Macro alone; the provider
  mailbox stays. Sends check it under the mailbox row lock
  (`reserve_send`, `queue_send`) or after `send_by_key`; mail after
  `revoked_at` never enters the index or a list. Never clear it.
- `core/src/admin.rs` runs the control plane's `mail` area (gRPC
  `MailAdmin`): it checks each destructive command's typed `confirm`,
  refuses releasing a seated agent's mailbox, and never names the user id.
- Card snapshots (`core/src/snapshots.rs`) take only `messageId`/`channelId` and fill
  capped fields (body cut to the excerpt) from the agent's own read; a reader outside the channel gets `404`.
