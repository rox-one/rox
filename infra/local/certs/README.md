# Local TLS materials

`just local`, `just stack up`, and standalone `bun run dev` create a private
certificate authority for this checkout under the ignored
`infra/local/generated/authority/` directory. Its private key is generated on
the developer's machine and never belongs in source control. The authority
stays unchanged between starts, so it only needs to be trusted once per
checkout.

The local stack issues a machine leaf under
`infra/local/generated/<instance>/proxy/certs/`; standalone Vite loads its leaf
from a temporary directory and removes it after startup. Both certificates
cover the detected hostname, `localhost`, `*.localhost`, and loopback IPs.

The tracked `test-ca.pem`, `localhost.pem`, and `localhost-key.pem` files are
test fixtures only. Never install their authority into an operating-system or
browser trust store.

## Remove the former shared CA

Older checkouts installed a shared `Rox Local CA` whose private key was tracked.
That key remains recoverable from repository history, so remove the old root
before trusting the generated replacement:

```bash
# macOS
sudo security delete-certificate -c "Rox Local CA" /Library/Keychains/System.keychain

# Linux (Debian/Ubuntu; this was the documented destination)
sudo rm -f /usr/local/share/ca-certificates/macro-local-ca.crt
sudo update-ca-certificates --fresh
```

In Firefox, remove `Rox Local CA` from Settings → Privacy & Security →
Certificates → View Certificates → Authorities.

## Trust the CA (once per checkout)

Start the stack or create this checkout's authority explicitly, then trust its
public certificate on the machine running the browser:

```bash
bash infra/local/certs/generate.sh

# macOS
sudo security add-trusted-cert -d -r trustRoot \
  -k /Library/Keychains/System.keychain infra/local/generated/authority/ca.pem

# Linux (Debian/Ubuntu)
sudo cp infra/local/generated/authority/ca.pem \
  /usr/local/share/ca-certificates/rox-local-development-ca.crt
sudo update-ca-certificates
```

Firefox may use its own certificate store: Settings → Privacy & Security →
Certificates → View Certificates → Authorities → Import
`infra/local/generated/authority/ca.pem`, then enable trust for identifying
websites. Restart the browser after changing trust.

`curl` against the proxy can pass
`--cacert infra/local/generated/authority/ca.pem` instead.

## Issue a leaf manually

```bash
bash infra/local/certs/issue-host.sh /tmp/macro-certs "$(hostname)"
```

This creates the checkout-local authority when needed and preserves it between
runs. The generated directory contains the machine certificate and key.

## Internal RPC certificates

Stack-up in both modes also issues each service that serves or calls an internal gRPC API
(`authentication-service`, `email-service`, `calendar-service`,
`document-storage-service`, `agent-harness-service`) a leaf of this CA under
`infra/local/generated/<instance>/internal-rpc/<service>/` with
`issue-internal-rpc.sh`. Its one URI SAN, `spiffe://rox.one/local/<service>`,
is the service's identity; it is issued for both server and client use.
`xtask_local` sets it, its key and the generated public CA on that service's
container as
`INTERNAL_RPC_CERTIFICATE`, `INTERNAL_RPC_PRIVATE_KEY` and
`INTERNAL_RPC_CA_BUNDLE` (the email pub/sub workers run as `email-service`).

## Rotate this checkout's CA

Stop local stacks and remove the current `Rox Local Development CA` from each
trust store before rotating it. Existing leaves stop validating, and the new
public certificate must be imported again. Normal startup only creates a CA
when this checkout has none.

```bash
bash infra/local/certs/generate.sh --rotate
```
