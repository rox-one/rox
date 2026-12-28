# mail_edge_service

A Cloudflare Email Worker: takes every letter for `@rox.one` from Email Routing
and gives a person's letter to `email_service` (`POST /email/inbound/raw`).
Everything else is forwarded to the company's mailbox. How mail travels and who
gets what: [Mail for @rox.one](../../docs/architecture/rox-mail.md).

## Checks

- `bun install`, `bun test` and `bunx tsc --noEmit --project tsconfig.json`,
  from here.

## Gotchas

- Throw on every doubt. A thrown error is a temporary failure, and the sender
  tries again; `setReject` loses the letter for good, and forwarding a person's
  letter shows it to somebody else.
- Only an answer with our own `code` counts. A 404 page of a gateway is not
  "unknown recipient".
- One letter to several people runs the worker once for each, and a failure for
  one repeats all of them: everything done here must be safe to repeat.
- `message.raw` can be read once.
- The reserved names come from `tooling/rox_namespace/protected.json` at build
  time: deploy the worker after changing them.
- Never log an address, and never write the fallback mailbox into the repository.
