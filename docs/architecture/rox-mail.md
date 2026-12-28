# Mail for @rox.one

Every account has one mailbox, `name@rox.one`, where `name` is its handle.
This page says how a letter gets into it and out of it, and which addresses are
not mailboxes. The mailbox directory is `rox_mailboxes`; the mail itself lives
in the same tables as connected Gmail and Outlook mail, under an `email_links`
row with `provider = ROX`.

## A letter from outside

```
sender ─SMTP─> Cloudflare Email Routing ─> services/mail_edge_service (Email Worker)
                                              │ company name: forward to the company's mailbox
                                              │ any other name:
                                              ▼
             POST /email/inbound/raw (email_service) ─> rox_inbound_deliveries, S3, email_* tables
```

- **Email Routing** ends the SMTP session. It refuses mail that fails both SPF
  and DKIM, follows the sender domain's DMARC policy, and puts its verdict on
  top of the letter as `Authentication-Results: mx.cloudflare.net; …`.
- **[`mail_edge_service`](../../services/mail_edge_service/AGENTS.md)** decides by the recipient
  alone, then hands the letter over byte for byte. A `+tag` is dropped.
- **[`inbound/raw.rs`](../../services/email_service/src/api/email/inbound/raw.rs)**
  checks the HMAC signature of the envelope before it reads the body, and the
  body against the digest in the envelope. It finds the mailbox, stores the
  letter once per mailbox and `Message-ID`, and publishes the usual new-mail
  events. A letter with no usable `Message-ID` gets one made of its headers and
  body, so a retry is still recognised.

The answer's `code` decides what the worker does:

| `code` | Letter |
| --- | --- |
| none, `accepted: true` | Delivered |
| `address_keeps_route`, `catch_all_forbidden` | Forwarded to the company's mailbox |
| `unknown_recipient` | Forwarded, or refused when `UNKNOWN_NAMES` is `reject` |
| `recipient_blocked`, `message_too_large` | Refused for good |
| anything else, or no answer | Temporary failure: the sender tries again |

A person's letter is never forwarded because something failed. Forwarding it
would show it to somebody else, and refusing it would lose it.

## Addresses that are not mailboxes

Mail holds sign-in codes, so a letter must never reach a person it was not meant
for. These addresses keep the route they had before mailboxes existed:

- Names in [`protected.json`](../../tooling/rox_namespace/protected.json) (the
  company's names and mail roles such as `postmaster`) and names shorter than
  three characters. Nobody can claim them. The worker forwards them without
  asking the service.
- An address somebody signs in with, or has an open invitation to. The service
  answers `address_keeps_route` even when the name also has a mailbox: a code
  sent into the mailbox could not be read before signing in, or would reach the
  mailbox's owner instead of the person signing in.

A new reserved name needs `rox_namespace.py --write` and a deploy of the worker.

## Spam

A letter goes to Spam instead of the inbox when its visible sender fails DMARC,
or when it claims to come from `@rox.one` without passing DMARC. Only the first
`Authentication-Results` field counts, and only the one Cloudflare wrote: a
sender can write others. There is no content filter.

## A letter to the outside

Mail between mailboxes is stored directly. Outside recipients go through Resend
([`scheduled_delivery.rs`](../../services/email_service/src/outbound/scheduled_delivery.rs)),
from the sender's own address only. All mailboxes share the domain with the
sign-in codes, so
[`send_limits.rs`](../../services/email_service/src/outbound/send_limits.rs)
counts outside recipients over 24 hours: a limit for each mailbox, a lower one
for new accounts, and one for all together. A refused message shows as failed
in the composer.

## Finding a letter

The worker logs each letter's outcome, size and `request_id` in Workers Logs,
never an address. The same id is `request.id` on the service's request span,
whose child holds `outcome` and `size_bytes`. The worker exports no spans.

## Settings

| Where | Name | What |
| --- | --- | --- |
| email_service | `ROX_INBOUND_HMAC_SECRET` | Without it the route refuses every letter |
| Worker secret | `INBOUND_HMAC_SECRET` | The same value |
| Worker secret | `FALLBACK_MAILBOX` | A verified destination address; never in the repository |
| `wrangler.jsonc` | `UNKNOWN_NAMES` | `forward` or `reject` |

Deploy email_service before the worker, and both before Email Routing sends mail
to the worker. To go back, point the routing rule at the forwarding address
again: neither the service nor the worker has to change.

`RoxMailboxProvisioner` in `rox_provisioning.rs`, an adapter for a separate mail
host, has no caller and is not part of this path.
