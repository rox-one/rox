# Local installation of RoxD

Status: the services' catalog, the choice of modules, the gateway, the status
report, the installer and the `roxd local` commands are built
(`crates/ai/local_services`, `crates/ai/roxd/cli/src/local_services.rs`), and
so is the tool that makes a set to install (`cargo x local-bundle`). No set is
published, and the app has no screen for it yet; see
[What is left](#what-is-left).

A person runs Rox's own services on their computer. Notes are always there,
every other module is loaded by choice, each service has its own address, one
can be stopped without the others, and it is always visible what works and why
something does not.

Not here: where a person's data lives and how it is synchronised
([Storage modes](#storage-modes)), and pairing the app with RoxD.

## Modules

| Module | Needs beyond the services of notes | All services together, right after the start |
| --- | --- | --- |
| `notes`, always loaded | | 2,410 MiB measured, 3,130 in the catalog |
| `tasks`, `projects`, `extensions` | nothing | the same |
| `search` | search index, search indexer | + 850 MiB |
| `files` | object store, file intake, pictures | + 230 MiB |
| `agent` | vault, agent, agent editing, notifications | + 1,320 MiB |
| `mail` | vault, mail, people | + 250 MiB |
| `calendar` | vault, calendar, people | + 190 MiB |
| all nine | | 5,050 MiB measured, 5,720 in the catalog |

The additions are the catalog's rounded-up numbers. `roxd local plan` prints
the sum for the current choice and the question before `load` prints the new one.

Tasks, projects and extensions live in the same server as notes, so not loading
them saves no memory; it only hides them.

Notes run without the search index: the document server starts without it when
`OPENSEARCH_REQUIRED_AT_START` is `false`, which the catalog sets here and
nobody else does. Search answers with an error until it is loaded. `load
search` then asks the indexer to read what was written before, because the
indexer itself hears only of later changes. The text of uploaded files needs
the `files` module as well. Chat messages have no such request, so those sent
before search was loaded are not found.

Notes do need the event log. Without it an open list never hears of a new
note: 0.2 s with it, nothing in 15 s without. Its memory is capped instead
(`KAFKA_HEAP_OPTS`): its own default grew to 1,030 MiB on the stand, the capped
one takes 400. The GraalVM build of Kafka takes 365, but its publisher calls it
experimental.

## Services

`needs`: does not work without it. `starts with`: must answer while the
service starts and may stop later. Each of the 24 was stopped in turn on a
running stack while 20 actions of the app were repeated; the last column is
what failed. A test keeps the catalog free of cycles and unknown names.

| Service | Containers | Needs | Starts with | MiB | Offline | Without it |
| --- | --- | --- | --- | --- | --- | --- |
| `database` | postgres | | | 350 | yes | almost everything |
| `cache` | redis | | | 220 | yes | signing in |
| `queues` | localstack | | | 440 | yes | background work: deleting for good, new notifications, finishing uploads |
| `events` | kafka | | | 450 | yes | open lists updating by themselves, search of new notes, agent sessions |
| `identity` | db, fusionauth | | | 640 | yes | signing in |
| `vault` | openbao | | | 110 | yes | nothing while the rest runs |
| `object-store` | minio | | | 140 | yes | uploading files |
| `search-index` | search | | | 820 | yes | search |
| `sign-in-mail` | mailpit | | | 20 | yes | sign-in codes |
| `gateway` | rox-gateway | | | 30 | yes | every address |
| `accounts` | authentication-service | database, cache, identity | queues, sign-in-mail | 130 | partly | signing in, chat messages |
| `documents` | document_storage_service | database | cache, queues, events, accounts | 290 | yes | notes, tasks, projects, files, search, chat, extensions |
| `live-text` | sync_service | | | 460 | yes | reading and editing the text of notes |
| `text-format` | lexical_service | | | 50 | yes | creating notes and tasks, agent sessions |
| `live-updates` | connection_gateway | cache | queues | 20 | yes | chat messages, agent sessions, live updates |
| `search-indexer` | search_processing_service | search-index, events, database, live-text, text-format | | 30 | yes | search of new notes; old ones are still found |
| `file-intake` | storage_events, storage_gate, document_upload_finalizer | object-store, documents, queues | | 60 | yes | uploads stay unfinished |
| `pictures` | static_file_service, static_file_cdn | object-store | queues | 30 | yes | avatars and pictures |
| `links` | unfurl_service, image_proxy_service | | | 30 | no | previews of links |
| `people` | contacts_service | database | queues | 30 | yes | suggestions of people |
| `notifications` | notification_service | database | queues, events, cache | 40 | partly | notifications |
| `agent` | agent_harness_service | documents, live-updates, text-format, events | queues, vault | 210 | partly | agent sessions |
| `agent-editing` | ai_editing_worker | live-text | | 960 | partly | agents' edits, reading a note as Markdown through the API |
| `mail` | email_service, email_pubsub_workers | database | cache, queues, events, vault | 110 | no | mail |
| `calendar` | calendar_service | database | cache, queues, events, vault | 50 | partly | calendar |

"Partly" is never left alone: the report names what is missing, for example
"answers from a model that runs in the cloud".

### Queues and keys after a stop

`queues` is LocalStack, which forgets every queue, bucket setting and
encryption key when it stops, whatever its volume is called. The first version
of this design missed it: after `down` and `up` the 20 actions still passed,
while background work was dead and the servers asked for lost queues more than
200 times a second.

`roxd local` therefore mounts a script that puts them back before `queues`
counts as healthy ([`queues.py`](../../crates/ai/local_services/outbound/src/queues.py)).
What has to exist is the file named by `resources`; the launcher prints it from
the code that prepares the development stack (`local-resources`). The keys are
made once, on the person's computer, and kept in LocalStack's own volume, so
credentials sealed before a stop open after it. A damaged key file stops the
start: a new key could not open them.

## Installing

```sh
roxd local install <directory of the set> [--load <module>]… [--no-start]
roxd local uninstall
```

The installer changes nothing outside `~/.macrod` and Docker. In this order it

1. checks every file of the set against the checksums in its manifest and
   refuses unlisted, changed or missing ones, and paths that lead outside;
2. checks the computer: a program that runs Linux containers and answers
   `docker compose`, enough memory for the chosen modules, free ports. On macOS
   and Windows that program is a virtual machine; others fit behind the
   `ServiceRuntime` port;
3. loads the images from the set, or names the ones that are missing;
4. makes the secrets on the computer (`local/secrets.env`, readable by its
   owner only). A newer set adds the ones it needs and keeps the rest. When the
   volumes hold data and the file is gone it stops: new secrets could not open
   that data;
5. copies the set to `local/bundles/<version>` and points `local/bundle` at it
   in one step;
6. removes the containers and networks of the earlier version, starts the
   loaded modules, and then removes the earlier version's images and copy.

Only `rox.local` addresses need more: `roxd local hosts` shows the lines, and
the person adds them and trusts the certificate. Without them everything works
at `rox.localhost`.

**Going back.** Install the earlier set over the newer one. If a version writes
a service's data in another format, `up` refuses before it starts anything,
until that data is copied and `roxd local accept-data <service>` is run. This
is a real trap: a newer Wrangler rewrites a table of `live-text`, after which
the older one does not open it.

**Removing.** `uninstall` removes the containers, networks, images and the set.
The volumes, the secrets and the choice of modules stay, and installing again
brings everything back. The secrets and the volumes are only of use together,
so a backup needs both. Nothing deletes a person's volumes.

**After the computer restarts** run `roxd local up`. Docker brings back a part
of the containers by itself, and `up` stops those that keep failing before it
starts the rest in order.

### A set

A directory with `bundle.json`; the fields are described in
[`bundle.rs`](../../crates/ai/local_services/core/src/bundle.rs). `cargo x
local-bundle` makes it from the local stack's own Compose files:

```sh
cargo x local-bundle --version 2027.1.0 --binaries <dir> --app <built site> \
  --image <container>=<image>… --archive --output <new dir>
```

- Every value published in this repository is replaced by a secret of the
  installation. One the tool does not know stops the build, and so does a
  setting nobody decided about.
- Only the gateway has a port. The other networks are closed (`internal`);
  only `links` reaches the internet, for previews and outside pictures.
- `local/secrets.env` ends with settings for the person's own keys, for example
  of a model provider. Once one is filled in, the next `up` lets the containers
  named by `connections` reach the internet as well.
- The features are those a local stack has (`local` in `feature-flags.json`),
  answered inside the installation.
- **For people**, build the server programs without the local stack's features
  (`return_passwordless_code`, `no_rate_limit`):
  [guide, section 8](../guides/production-rox-one.md). The tool cannot see it.
- The site has to be built with `VITE_ROX_SELF_HOSTED_ORIGIN=same-origin`, or
  it asks the hosted servers.
- Files are kept in volumes of 64 MB. The store would make them 1 GB on a large
  disk, and with a few GB free it then takes no uploads.

### Files

| Path in `~/.macrod` | Contents | Written by |
| --- | --- | --- |
| `local-modules.json` | loaded modules, services stopped by hand, on or off | `roxd local` |
| `local/bundle` | a link to the installed set | `roxd local install` |
| `local/bundles/<version>/` | the copy of the set | `roxd local install` |
| `local/secrets.env` | the installation's own secrets and the person's keys | `roxd local install`, the person |
| `local/data-formats.json` | the format each service's data last ran with | `roxd local` |
| `local/status/status.json` | the report below | `roxd local` |
| `local/status/index.html` | the status page | `roxd local` |
| `local/gateway/` | the gateway's configuration and the script for `queues` | `roxd local` |
| `local/lock` | held while a command changes something | `roxd local` |

## Addresses

| Address | What | Needs |
| --- | --- | --- |
| `https://rox.local` | the app under `/app/`, services under the same paths as on the site | hosts lines, trusted certificate |
| `https://<service>.rox.local` | one service, for example `documents.rox.local` | the same |
| `http://rox.localhost`, `http://<service>.rox.localhost` | the same without encryption | nothing |
| `services.` before either name, or `/services/` | the status page | |

- `.local` belongs to multicast DNS
  ([RFC 6762](https://datatracker.ietf.org/doc/html/rfc6762.html)), so without
  hosts lines the names would be asked of the whole network.
  `roxd local hosts` prints the lines and changes nothing. They include `::1`,
  because a missing IPv6 line makes some systems wait for the network first.
- Browsers resolve `*.localhost` to this computer and treat it as
  [secure](https://developer.mozilla.org/en-US/docs/Web/Security/Secure_contexts),
  so sign-in and storage work there without a certificate.
- Passkeys and signed file links are bound to a name. A person who starts at
  `rox.localhost` and moves to `rox.local` registers the passkey again.
- A service that is off answers `503` with
  `{"error":"service-off","service":"calendar"}`, so the app can say which one.

## Commands

| Command | Link |
| --- | --- |
| `roxd local status [--json]` | `rox:///services`, `rox:///services/<service>` |
| `roxd local start <service>`, `stop <service>` | `rox:///services/<service>/start`, `…/stop` |
| `roxd local load <module>`, `unload <module>` | `rox:///services/modules/<module>/load`, `…/unload` |
| `roxd local install`, `uninstall`, `up`, `down`, `plan`, `watch`, `hosts`, `accept-data` | none |

Any page can open a link, so one that changes something is never carried out
at once. `roxd local open <link>` answers with a question that names what stops
working, and only `--confirmed` runs it. Links take no parameters; anything
unknown is refused, not guessed. `install`, `uninstall`, `down` and
`accept-data` have no link.

`up` keeps a service that was stopped by hand stopped. `stop` stops only the
named service. After `down`, `up` and `load` start every loaded module again,
`unload` leaves everything stopped, and `start` asks for `up` first.

## Status

`roxd local status --json` and `local/status/status.json` hold the same report.
`roxd local watch` renews it every 5 seconds.

```json
{
  "schema": 1,
  "checkedAt": 1798429517,
  "runtimeAnswers": true,
  "version": "2027.1.0",
  "modules": [
    {
      "name": "notes",
      "state": "limited",
      "reason": { "kind": "without", "losses": [{ "service": "links", "lost": "previews of links" }] },
      "worksOffline": { "level": "yes" }
    }
  ],
  "services": [
    {
      "name": "links",
      "state": "stopped",
      "reason": { "kind": "stopped-by-hand" },
      "version": "2027.1.0",
      "dataFormat": null,
      "worksOffline": { "level": "no", "limit": "previews of links and outside pictures" },
      "host": "links.rox.local"
    }
  ]
}
```

| State | Means |
| --- | --- |
| `available` | answers its check, and so does everything it needs |
| `limited` | works; `losses` names what does not |
| `starting` | not ready yet |
| `unavailable` | should work and does not |
| `stopped` | stopped by a person: one service, or everything with `down` |
| `not-chosen` | no loaded module uses it |
| `not-installed` | chosen, but not in the installed set |
| `unknown` | the program that runs the services does not answer |

| Reason | Means |
| --- | --- |
| `stopped-by-hand` | a command stopped it |
| `ended` | it ended on its own, with `code` |
| `restarting` | it keeps ending and starting |
| `not-answering` | it runs and fails its check |
| `needs` | it waits for `service` |
| `without` | it works with `losses` |
| `not-checked` | it runs and has no check of its own |

Readers treat a report older than 20 seconds as old and never show its states
as current. An unknown `schema` is read as `unknown`. `version` is the
installed set; after an update it runs from the next `up` on.

## Storage modes

Modes belong to an account and services to a computer, so the report has no
mode and `roxd local` reads none. The `mode` record beside an account's data
file is owned by the [storage modes design](roxd-modes.md); `worksOffline`, `dataFormat` and
`state` are what it reads from here.

## What was checked

On a Linux stand in the cloud with made-up data, at commit `fb0b6addbc`. The
20 actions are sign-in; creating, reading and editing notes (in two tabs, and
through the agents' editor); creating tasks and projects; lists of documents,
projects, extensions, mail, calendar, notifications and people; an upload with
its download; a chat message; live updates; search by name and by text; and an
agent session up to the point where it is ready for a question.

| Check | Result |
| --- | --- |
| Notes alone, from nothing | 13 containers answer in 28 s |
| All nine modules loaded one by one | each in 4 to 15 s, all `available` |
| 20 actions through `https://rox.local` | 20 of 20 |
| The same with the containers' way to the internet blocked | 20 of 20 |
| Everything stopped and started again without the internet | 35 s, 20 of 20 |
| Notes with no search index at all | start in 29 s; an open list hears a new note in 0.2 s |
| Search loaded later | 23 s; a note from before is found. With the index emptied by hand, 276 documents and 37 projects are back within 12 s |
| Queues and keys after a full stop | 29 queues, 9 buckets, 10 keys back; text sealed before opens after; no failed calls in 15 s |
| `live-text` stopped by link | asks first; projects, files, extensions, mail, calendar, chat and agent sessions go on; `up` keeps it stopped; after `start` older notes read back whole |
| A service killed, another frozen | `unavailable` with the reason; the others go on |
| Watcher ended | the page says within 22 s that its data is old |
| Unknown host names and link forms, another page at the sign-in codes | refused |
| First `up` with nothing but the installed set | notes `available` after 31 s, the status page answers |

The first start without the internet failed until three Wrangler settings were
added (`WRANGLER_OFFLINE` in the catalog): `live-text` waited more than two
minutes for an update check and held everything after it.
`WRANGLER_HIDE_BANNER` is the one that skips the check. It is not in
Cloudflare's documentation, so check a cold start without the internet after
every Wrangler update.

The installer, on the same stand with a set of development builds and the real
site, in Chromium:

| Check | Result |
| --- | --- |
| Install from nothing, notes alone | 69 s, 15 containers, 2.4 GB of memory |
| A new person signs up through the app's screens and writes a note | a second tab shows it; every request goes to the installation's address |
| The other eight modules loaded | 124 s, all `available`; 20 of 20 actions |
| Newer set over an older one | 64 to 66 s; the older containers, networks, images and copy are gone, the data is there |
| Uninstall, then install again | 13 s and 49 s; the person signs in with the same passkey and reads the old note |
| Containers' way to the internet cut | cold start 70 s, 20 of 20 actions, a note in the app, no packet tried to leave |
| The same open, listened to for 75 s | no container asked for anything outside |
| Computer restarted | one `up`, 88 s |
| `live-text` stopped by link | 16 of 20 actions go on, the cause is named, `start` brings the rest back |

Not checked: an answer from a model, macOS and Windows, code in an agent's
sandbox, a real phone, a set with release builds.

## Security

- The gateway listens on `127.0.0.1` only, has a read-only file system and no
  extra rights, and refuses other host names, so an outside page cannot reach
  the services by pointing its name at this computer.
- A set publishes the gateway's ports alone; the development Compose files also
  publish those of the database, the search index and others.
- Other users of the same computer can open the local addresses.
  `sign-in-mail` shows sign-in codes to them, so on a shared computer codes
  are no protection. The gateway refuses other pages there with `403`:
  Mailpit before 1.28.2 accepts WebSockets from any page
  ([CVE-2026-22689](https://osv.dev/vulnerability/CVE-2026-22689)). A set has
  1.28.2; the development stack still has 1.20.
- The servers accept plain HTTP for the installation's own address only when
  its host ends in `.localhost`, which browsers treat as secure.
- The checksums find a damaged set, not a forged one: they are in the set
  itself. A published set needs a signature.
- `live-text` has a fixed list of origins. The gateway replaces the origin only
  for the installation's own page; any other keeps its own and is refused.
- Nothing trusts a certificate, edits the hosts file or changes a firewall by
  itself.

## What is left

1. Publishing a set: where, who signs it, and whether the licences of FusionAuth
   and Redis Stack allow passing their images on.
2. Release builds. The server image is about 2.4 GB with development builds.
3. The app: `rox:///services…` handed to `roxd local open` with a question
   (`apps/web/tauri/navigation_plugin/src/scheme.rs`), and a settings screen
   that reads the report. Without the `agent` and `mail` modules the app's setup
   shows their steps as unavailable, and one can go on.
4. `roxd local watch` as a part of the daemon, and `up` after a restart.
5. A health check of its own for `agent`: `load agent` returns about 10 s
   before the first session can start.
6. One broken module makes every later `load` report a failure, although the
   new module is loaded.
7. Passkeys belong to `rox.localhost`; at `rox.local` they are registered again.
8. Agents run code only with a key of a sandbox provider.
9. Notes without any server on the desktop. Today only the native mobile app
   opens notes with nothing running.
