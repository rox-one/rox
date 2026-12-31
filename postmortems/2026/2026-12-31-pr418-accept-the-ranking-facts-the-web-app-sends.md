---
pr: 418
title: "fix(local-cache): accept the ranking facts the web app sends"
date: 2026-12-31
area: "local-cache"
crates:
  - "cache-core"
  - "github_pull_requests_outbound"
paths:
  - "crates/local_cache/cache_core/src/people.rs"
  - "crates/local_cache/cache_core/src/people/test.rs"
  - "crates/integrations/github_pull_requests/outbound/src/pg_github_pull_request_repo/listing/test/review_metadata.rs"
severity: user-facing
source: written
---

# fix(local-cache): accept the ranking facts the web app sends

[#418](https://github.com/rox-one/rox/pull/418).

## Symptom

The on-device search for people stopped working soon after the page had read a
person's direct messages or mail correspondence. Offline it answered "Local
contact search is unavailable". Online, suggestions came from the server's
pages instead of the local ranking.

## Root cause

The rename of the product changed the Rust field behind `macroFrecencyMs` in
`PersonFacts` to `rox_frecency_ms`. Its wire name comes from the field name, so
it changed too, while the web app, the checked-in schema and the generated
TypeScript kept `macroFrecencyMs`. `PersonFacts` refuses unknown fields, so the
engine rejected the whole batch of up to 500 people. The publisher then started
a new snapshot, which failed the same way and was never committed, and an
uncommitted snapshot leaves every search `contextPending`.

`checked_in_transport_schema_matches_rust` failed on this in the main branch,
and nobody acted on it.

## Fix

The field states its wire name, `macroFrecencyMs`. The name stays the old one
because the web app and the schema already use it. App builds made with the
defect keep it until they are updated: the engine is compiled into them.

A search for other renamed fields whose old name is still in use found one
more, in a test only: the pull request stack test read `macroPrId`, while the
server and the web app both say `roxPrId`.

## How it was found

The failing schema test, noticed during unrelated work in the same crate. The
effect was confirmed in Chromium with the real publisher, host and engine: the
engine from the main branch refuses both publications, the fixed one takes them
and ranks people by them.

## Prevention

`ranking_facts_sent_by_the_web_app_are_accepted` parses the facts as the web app
writes them, and the schema test passes again, so it can report the next
difference. The explicit name does not depend on the field name, so another
rename leaves it alone.

## Prior art

- `postmortems/2026/2026-12-27-pr99-rename-names-inside-patterns.md`: the same
  rename changed one side of a pair of names; tests were red and unseen.
- `postmortems/2026/2026-12-08-pr250-rank-composer-recipients-by-frecency-and-local-part.md`:
  added these facts and the rule that older hosts refuse them.
