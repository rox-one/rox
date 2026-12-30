---
pr: 407
title: "fix(site-sign-in): look a visitor up without cookies"
date: 2026-12-30
area: "site-sign-in"
crates:
  - "site_sign_in"
paths:
  - "postmortems/2026/2026-12-30-pr407-look-a-visitor-up-without-cookies.md"
  - "tooling/site_sign_in/README.md"
  - "tooling/site_sign_in/rox-sso.js"
severity: user-facing
source: written
---

# fix(site-sign-in): look a visitor up without cookies

[#407](https://github.com/rox-one/rox/pull/407).

## Symptom

On the first site published with `rox-sso.js` nobody signed in to Rox was
recognized, and "Войти" opened the plain login page, which does not lead back to
the site.

## Root cause

The script asked `/auth/session/site/ready` with `credentials: 'include'`, which
needs `access-control-allow-credentials` in the answer. The service sends it, but
the proxy in front of app.rox.one keeps it only for the app's own origins. The
browser refused the answer, and the script took that for a service that is down.

## Fix

The script asks without cookies and reads only whether the service answers. The
redirect through `/auth/session/site/start` says who the visitor is, as it
already did on the domains outside rox.one.

## How it was found

A walk through the first published site in a real browser, before the other
five were published.

## Prevention

The README beside the script says that the request carries no cookies and why.
No automated test covers the proxy: its rules are not in this repository. After
publishing a site, press "Войти" there and check that the browser goes through
`/auth/session/site/start`.

## Prior art

None found: searched the postmortems for `credentials`, `cors` and `proxy`.
