# Independent iCloud Calendar connections (AC-01)
 
iCloud is not an email integration: no fake `email_links` row, no
`CalendarAccessTokenProvider` bearer token containing an app password, no
implicit sharing through email inboxes. Independent connection identity is
tagged separately from existing email-backed calendar identities. The first
migration adds an owner-only connection table and dedicated encrypted app
password store, independent of legacy calendar tables. The adapter is behind
the compile feature `icloud`, not wired into the production composition or
a public route. No Apple traffic is sent in AC-01.
 
Existing calendars retain their original semantics. Actual current readers
and effects are still email-link bound: `calendar_events/outbound/src/pg.rs`,
`pg/{calendar_color,changes,invitations,outlook,source_access,sync_health,export,guest_policy}.rs`,
`pg_sharing.rs`, `pg_team.rs` and `pg_team/ooo.rs`, calendar service outbox
and its tests, core provider targets/mutations, and email/calendar integration.
`calendar_accounts.email_link_id` is a mandatory unique email link FK;
`calendar_events.source_link_id` and source composite identities also rely on
the existing link lane. This change intentionally leaves those columns, joins,
constraints, outbox records and Google/Outlook/Rox readers untouched.
 
Before an independent source appears in the calendar view, add a separate
provider-neutral projection lane (or migrate every reader with a compatible
dual-read rollout), explicit owner authorization at source lookup, occurrence
projections and calendar list/query/availability paths. Do not write iCloud
rows into the legacy lane until all its consumers support the new identity.
 
The server owns a dedicated app-password KMS key, and authenticates a real
person before creating a connection. PostgreSQL independently checks the
canonical actor and stable owner mapping; all credentials and future sync
effects are fenced by connection generation. Reconnect verifies the same
Apple Account; mismatch does not replace existing identity. Local disconnect
or terminal authorization rejection immediately increments generation and
erases ciphertext; no provider-side event modification is performed. The
CalDAV worker must fence every snapshot commit after network I/O; no
long-lived plaintext or token caching.
 
Follow-up gates: AC-02 bounded, fixed-origin iCloud discovery and read-only
CalDAV snapshot transport plus durable cursors/leases; AC-03 owner-only
calendar selection, projection and UI, status/disconnect/reconnect; AC-04
conditional write support preserving unknown ICS and recurrence/invite behavior.
Keep runtime enrollment and write flags off until the corresponding full
flow is tested. Never use live Apple credentials in tests or repository.

## AC-02a read-only CalDAV transport

The adapter uses the fixed `https://caldav.icloud.com/` discovery origin and
only exact Apple `p<digits>-caldav.icloud.com` HTTPS DAV hrefs (port 443, no
userinfo/query/fragment). Redirects and proxies are disabled; the endpoint
policy is rechecked immediately before attaching Basic authentication.
Read-only PROPFIND discovers principal/home/collections and REPORT queries
bounded 366-day windows or multigets at most 100 known resource hrefs.
Namespace-aware bounded XML rejects DTD, external/unknown entities, excessive
nesting and unexpected response statuses. Unknown ICS properties and ETags
are preserved in memory for later projection. No report absence is considered
a deletion; incomplete or oversized responses return errors. No persistent
cursor or synchronization effect exists yet. The future durable sync lane
must persist the verified principal, collection membership, generation and
lease, parse RFC 5545 recurrence/time zone/all-day semantics and reconcile only
proved complete scope. References: RFC 4791 sections 7.8/7.9 and RFC 6578.

## AC-02b private, fenced cache

Enrollment now persists the verified DAV principal and calendar home, and
reconnect checks those exact identities as well as the login before replacing
credentials. Discovery records private unselected collections without deleting
missing entries. The owner selects a collection; toggling selection increments
its selection generation and invalidates the lease. A bounded query runs
without holding a database transaction; commit locks and independently
rechecks owner, connection generation, selection generation, exact nonce and
live lease. It only upserts ETag/raw ICS (batch size capped by response bounds).
An empty result does not delete anything. Reconnect clears stale leases, local
disconnect fences every later cache commit. Disconnect, reconnect and a rejected
app password erase the connection's cached events and the text of its unfinished
writes in the same transaction, and unselecting a calendar erases that calendar's;
Apple keeps its events and a later read fetches them again. No sync token or complete-snapshot
deletion is implemented; no legacy calendar event/outbox is written. A later
projection must parse ICS and enforce owner-only reads; runtime UI/worker rollout
remains disabled until those paths are actually integrated and tested.

## AC-03a RFC 5545 read projection

The parser unfolds content lines, decodes escaped TEXT, preserves UID and
original occurrence key, uses exclusive all-day DTEND and absolute UTC or
known IANA TZID starts, and requires an explicit timezone for floating times.
Bounded rrule expansion applies EXDATE/RDATE, moved and cancelled detached
exceptions, preserving original recurrence identity. Unknown/custom TZID,
nonexistent DST times, unsupported recurrence RANGE, period RDATE and nominal
multi-day timed durations fail closed; raw ICS stays cached. The owner-private
projection query filters exact current generations and selected collections,
streams bounded rows, caps occurrence/text output and reports unreadable
resources explicitly. It never writes legacy events, sharing or reminders.

Isolated real Rust 1.94 verification: core/storage/transport plus import and
projection, 15/15 unit tests passed using real KMS, patched SQLx, quick-xml,
reqwest and rrule with extracted exact existing time model definitions. SQLx
PostgreSQL fixture bodies compiled but real full-schema DB fixtures not run.
PGlite synthetic matching schema applied both migrations, prepared all 17
actual SQL statements and exercised owner, selection, stale lease, generation,
principal, non-destructive cache, disconnect and owner-only projection filters.
Full workspace compilation and an actual iCloud account remain unverified.

## AC-03b gated calendar service

The calendar service mounts a separate /icloud read lane (gateway prefix
/calendar). The feature requires CALENDAR_SYNC_ENABLED,
ICLOUD_CALENDAR_READ_ENABLED and a dedicated ICLOUD_CALENDAR_KMS_KEY_ID;
otherwise availability is false and all data operations are refused.
Only a person's own signed session is admitted, not SDK, internal, agent,
account-manager or program execution. The database independently checks
canonical ownership. Five discovery attempts per owner per 10 minutes are
leased durably and an eight-request per-process semaphore bounds discovery.
Credential DTOs are redacted/non-Debug, app-password storage zeroized on drop.
New connections verify actual Apple principal/home; no auto-selection.
Owner selection and explicit sync remain generation fenced, background due
work polls selected calendars and uses the same durable lease. An explicit sync
needn't wait for the schedule: it is admitted a minute after the last complete
read, and after one recorded as failed or unfinished when the next read is due.
A read cut off before it is recorded holds the calendar for its 90-second lease. The
calendar of a closed or suspended account is neither read nor written, and such
an account can't connect one. The read-only
events response contains local UI-only IDs, not underlying hrefs or legacy
mutations. Unreadable resource count and explicit HTTP failures prevent false
empty-success behavior. No public sharing, agent access, reminders, invites,
remote deletes or writes. Full service and UI integration verification still required.

The cache records the last successfully queried start/end and connection
generation. Selection changes and reconnect clear coverage. The events DTO
reports `syncPending` and `partialCoverage` separately from unreadable
resources: a first sync or date window beyond proved coverage does not render
as an authoritative empty calendar. Synthetic PGlite applied all three
migrations and prepared the 19 distinct dynamic SQL statements (20 including
a duplicate scheduling statement); rate cap/reset, due selection, coverage
and owner/lease lifecycle passed. The isolated Rust module suite remains
15/15 after these changes. Full calendar-service check pending.

Real workspace runtime verification: Rust 1.94 `cargo check --offline -p calendar_service --lib --bins` succeeded in isolated cloud tracked-source checkout with the exact iCloud stack over the cached repository baseline. Actual calendar_events_core and calendar_events_outbound compiled. `--all-targets` was blocked by four unchanged legacy calendar_outbox test SQLx queries missing offline metadata; host test binary/full database fixtures not run. No production or real Apple account used.

## AC-03c private frontend lane

The calendar settings expose Apple app-specific password connection only when
owner-session availability says enabled. Manual secret inputs are never stored
in mutation/query caches and are cleared on submit/cancel/account change;
requests explicitly use the personal-session client. Calendar selection is
private, background/on-demand sync and reconnect/disconnect are separate from
email accounts. The main personal grid adds a distinct prefixed FullCalendar
input lane: not mapped to legacy CalendarEvent or event lookup maps, not
editable or draggable/resizable, clicks only open a plain read-only details
modal. No sharing, RSVP, calendar mutation or agent action. The phone month
and agenda views are explicitly outside this MVP. Total query failure, partial
coverage, unreadable events, initial sync and reauthorization are shown
explicitly, not converted to a successful empty calendar.

Actual Bun 1.3.5 focused grid and overlay tests: 5/5, 19 assertions. Biome safe
checks/formatting passed for 13 changed TypeScript files. Strict focused
TypeScript compilation of new modules passed with actual Solid, TanStack and
FullCalendar packages, plus narrow app-interface declarations. Full web app
build/typecheck and visual end-to-end account test are still unverified.

## AC-04a — conditional simple-event write transport (not exposed)

- Separate optional `icloud-write` compile feature, not enabled by read host. Discovery defaults missing DAV privileges to no write; collection/member privilege sets are freshly checked before a future durable-fenced operation.
- Deterministic operation UUID, UID and creation timestamp; PUT create `If-None-Match: *`, update/delete exact strong `If-Match`. No blind mutation retry; ambiguous outcome requires exact GET readback, otherwise uncertain. No external mutation is triggered by discovery, sync or disconnect.
- Patch only ordinary non-recurring non-invited events; preserve untouched raw iCalendar lines, unknown properties and alarms. Recurrence, attendees/organizer, scheduling, weak ETags and malformed input are refused.
- This is transport only; before enablement, persist and fence an owner/selection/privilege generation + exact operation receipt and exclusive sync/write lease, wire separate default-off runtime host API and UI, verify actual Apple interoperability with explicit consent. No live credentials or provider requests used.

### AC-04a / AC-04b evidence and durable receipts

Actual isolated Rust 1.94 tests passed 22/22 with the real KMS, SQLx fork, reqwest, quick-xml and recurrence dependencies; synthetic fixtures only. PostgreSQL WASM applied all four independent migrations and prepared 22 exact store queries. Verified owner + generation + privilege/selection fencing, mutual exclusion of read/write leases, stale nonce rejection, terminal receipt/replay, and explicit deletion scope. Full production migration or Apple interoperability is not verified.

The write-intent store binds a client operation UUID to exact personal account, connection, selection, permission generation and request. Existing operation/unknown outcomes reconcile by GET only; never retry the mutation. Active read leases prevent writes and active write leases prevent stale read snapshots. Per-resource local opaque UUID and observed ETag are required for changes. The transport disables automatic reqwest retries and restricts writes to direct safe .ics members. Discovery defaults ACL absence to deny and fresh provider ACL is checked before re-fencing. Reconnect invalidates old generation; disconnect erases credentials and never targets provider events. An already authorized remote request may finish while disconnect occurs; stale completion cannot update cache. No public activation or deployment; receipt retention and account pilot are release gates.

## AC-04c — default-off personal simple-write API

`ICLOUD_CALENDAR_WRITE_ENABLED=false` is separate from the already default-off read and calendar-sync gates. The calendar service composes only the personal-session owner route `POST /icloud/{id}/calendars/{collection}/write`; no agent/service-token/share APIs. The client must submit a stable operation ID, current generation, an exact opaque resource ID and visible ETag for update/delete; request rejects provider href, identity, recurrence and invite fields. Advisory capabilities appear only for selected writable collections and simple objects while all gates are enabled. Results explicitly distinguish confirmed/conflict/busy/uncertain/forbidden/reauth; same-operation retries never resend after in-flight ambiguity.

A distributed per-owner quota permits 30 new operations per ten minutes; explicit retry of an existing operation is distinct. Terminal receipts retain a request SHA-256 digest and clear duplicate ICS payload; stale nonterminal intents become nonreusable, payload-free uncertain tombstones after seven days. The maintenance path is local only. This migration assumes the previously unexposed foundation has no raw request records; it fails closed rather than silently reinterpret them.

Verification: actual full calendar_service library and binary `cargo check --offline --locked --jobs 2 -p calendar_service --lib --bins` passed (Rust 1.94). Isolated actual module tests 22/22. PGlite synthetic five migrations, 24 exact prepared SQL queries and quota/terminal scrubbing/expired tombstone lifecycle passed; not the production DB or a full host test suite. UI and genuine Apple app-password pilot remain separate gates. No live credentials, Apple calendar mutation, production change or paid build performed.

## AC-03/04d — user-facing private grid, phone month, agenda and simple editor

The existing main grid remains an independent non-draggable iCloud lane. Phone month shows private day count badges and a separate day-sheet list, using exclusive all-day ends and local timed overlap. Agenda renders separate private rows and prevents genuinely populated days from being collapsed into empty adjacent groups or windows; failures and incomplete coverage remain explicit. No synthetic legacy calendar/account/event ID or sharing/agent grants are introduced. Private form, login/calendar labels, event rows/details and grid chips are capture-excluded; app passwords are cleared after attempts and not placed in mutation/query cache.

When the separate server write gate and selected calendar capability permit, create opens in iCloud calendar settings; simple edit/delete opens from an eligible iCloud event's details. Date/time, title, description and location only; edit sends only changed fields. Delete requires explicit Apple deletion confirmation. A stable operation UUID and frozen exact request are reused to check busy/uncertain operations; there is no blind new retry. Existing provider ETag and opaque resource UUID are mandatory. No complex recurrence editing, invitations, drag/resize, sharing, or agents.

Verification: actual repository-pinned Vitest 5.1.0, four synthetic suites, 10/10 passed; actual repository Biome config checked 19 changed files. Strict focused TypeScript check passed with real Solid/TanStack/FullCalendar libraries and narrow declared surrounding app interfaces. Full monorepo typecheck and actual browser interaction/E2E remain unverified; separate real Apple app-specific-password read-only pilot and then a disposable-calendar write pilot require explicit authorization. Production/deployment untouched; both flags remain OFF. Draft stack is reviewable but must not be mistaken for an end-to-end rollout.

## AC-02 follow-up — bounded positive presence reconciliation

A complete bounded calendar-query REPORT still never deletes by omission. Each cycle rechecks at most six already-cached omitted members via authenticated fixed-origin GET (three concurrent, 8-second/1MiB per member). HTTP 200 with valid ETag/ICS refreshes a moved object; only explicit 404/410 allows an exact local cache deletion, never a provider write. The exact owner, connection/selection generations, current read lease, cached member href and old ETag guard the operation. Redirects/auth failures, malformed/oversize responses, timeout, 403 and any other ambiguity retain the cache and surface incomplete/pending status; 401 requires reconnect. Report-seen vs independently-verified presence prevents polling every historical object on each bounded query; old outside-range objects get periodic rechecks and backlog is bounded. Read/write lease exclusion remains intact.

Actual Rust 1.94 full calendar_service lib+bins check passed (29.93s), module unit tests 23/23, and synthetic PGlite six migrations + 14 exact read SQL queries passed owner/nonce scope, non-destructive empty report, GET 200 moved cache refresh, GET failure partial status, and exact 404 local tombstone only. Real provider behavior, full production-schema migration and app E2E still not verified. No Apple data or mutations were used.

### Additional UI interaction evidence

A real headless Chromium session rendered the exact new Solid iCloud editor through a Vite fixture with synthetic surrounding app interfaces and fake API responses (no real account/provider; not the full Rox app). The create flow returned busy then uncertain then confirmed: all three requests reused the same immutable operation UUID/body and personal-session option. Editing sent only the changed title with the exact opaque resource ID and ETag, displayed conflict, and offered no new automatic mutation. Deletion required explicit second confirmation and carried the exact ETag. Turning off the write gate hid the editor and issued no request. No browser page errors in this fixture. Full Rox UI/browser and actual Apple CalDAV interoperability still require the release gates above.

## Explicit account-scoped deployment pilot

Even when `CALENDAR_SYNC_ENABLED` and `ICLOUD_CALENDAR_READ_ENABLED` are true, iCloud remains unavailable unless the authenticated personal owner UUID belongs to `ICLOUD_CALENDAR_READ_PILOT_OWNER_IDS` (comma-separated canonical FusionAuth user UUIDs; missing or blank denies everyone). `ICLOUD_CALENDAR_WRITE_ENABLED` additionally requires membership in the independent `ICLOUD_CALENDAR_WRITE_PILOT_OWNER_IDS`, which must be a subset of the read pilot. Invalid/nil/wildcard/non-UUID configuration or out-of-scope write membership fails closed. No identifiers are embedded in source, and there is no public rollout switch.

Availability, every direct route, owner write references and collection capabilities enforce the same gate; scheduled reads select only allowlisted owner UUIDs in SQL and the host rechecks before synchronization. The KMS/DB/selection/generation checks remain independent. Empty read pilot avoids starting the iCloud host or worker at all. Gate changes are configuration/restart operations; disabling a pilot owner fences subsequent requests/sync (a previously already-authorized in-flight request may finish under the existing durable fencing). Local tombstone retention maintenance invokes no provider calls. No production config or actual account changed.

Verification: actual Rust 1.94 `cargo check --offline --locked --jobs 2 -p calendar_service --lib --bins` passed (16.12s); isolated exact module tests 26/26 including three pilot gate tests; PGlite synthetic six-migration schema prepared/executed the exact scheduler query and verified empty-deny, single-owner membership, unknown owner denied and agent denied even when the agent UUID appears in the list. Full production DB/HTTP E2E and real Apple pilot are still separate release gates. The free Dot Cloud lacks Nix/Docker/stack binaries and sufficient full-stack disk; the repository `local-preview` procedure on a capable existing Linux runner is `just doctor-local` then `just run_local --no-doppler --instance icloud-e2e`, not a hosted frontend-only preview. Follow-up synthetic TLS fixture should use test-only loopback resolution of exact Apple host names, deny all other DNS and trust only an ephemeral fixture CA; no production URL override or disabled TLS verification. This fixture has not been executed.
