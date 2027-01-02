# infra/self-hosted

## What it is

Pieces a single-server Rox stack needs in place of managed cloud services.

## Scope

- Owns: `storage_gate.py`, which checks CloudFront-style signed file links and
  redirects a valid one to a short-lived S3 link; `storage_events.py`, which
  turns the storage's webhook (`notification.toml`) or R2's Cloudflare queue into
  the S3 upload messages the services wait for; `storage-routes.caddy`, the
  proxy routes for both and for static files; `static-files-policy.json`, which
  lets a static file be read by id without a signature (`xtask_local` applies it
  to local stacks too); `storage_edge.mjs` with its `wrangler` file and
  `r2-cors.json`, the Worker that replaces those routes when files are in R2.
- Not here: link signing → `services/document_storage_service`,
  `crates/documents/documents/outbound`; the storage key pair →
  `crates/aws/rox_aws_config`.

## Checks

- `python3 -m unittest discover -s infra/self-hosted -p "test_*.py"`
- `node --test infra/self-hosted/storage_edge.test.mjs`

## Gotchas

- Standard library only: both services run in a bare Python image, and the
  Worker has no packages.
- Installed apps may open only `rox.one` addresses, so links stay below the app's
  own origin wherever the bytes are; never hand out the storage's own host.
- The Worker repeats the rules of `storage-routes.caddy` and of
  `infra/packages/shared/src/file_host_response.ts`: change them together.
- A bucket needs both a path in `notification.toml` and a queue in
  `BUCKET_QUEUES`; the storage reads the file only at start.
- The static file service rejects a message that lacks any S3 field, so keep the
  full record in `s3_message`.
- The signed resource is the public URL, so `PUBLIC_URL` must match the
  distribution URL the services sign, including the path prefix.
- Static file ids are the only protection of chat images, as on the CDN: the
  policy must never allow listing or another bucket, and the route must keep
  its sandboxing headers, because users choose the bytes it serves.
- The proxy must pass the untouched request URI in `X-Original-Uri`; a decoded
  or rewritten one fails the signature check.
- `S3_HOST` is the host the storage sees after the proxy, not the public one.
- Never log a request: a signed link is a credential.

## Related

- Docs: `docs/guides/production-rox-one.md`, section 9
