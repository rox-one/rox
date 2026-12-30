# Data cleanup on a self-hosted server

`data_cleanup` (`services/data_cleanup_service`) erases data whose retention time is over.
It runs once and exits, so a timer starts it. Hosted environments run the same policies as
scheduled Lambdas; use one or the other, not both.

## Jobs

| Job | Erases | Replaces |
| --- | --- | --- |
| `chats` | AI chats in trash for 30 days | `deleted_item_poller`, `delete_chat_handler` |
| `documents` | Queues documents in trash for 30 days; `document_storage_service` erases them with their files | `deleted_item_poller` |
| `projects` | Projects in trash for 30 days, children first | `deleted_item_poller` |
| `crm-trash` | CRM removals past their 30 days in the CRM Trash | `deleted_item_poller` |
| `notifications` | Notifications older than 30 days ([policy](notification-retention.md)) | `notification_retention_handler` |
| `link-attempts` | Sign-in and mailbox link attempts older than a day | the user link cleanup Lambda |
| `email-attachments` | Queues stored attachment copies whose email is gone and whose file nothing else shows; the email workers erase them | the email SFS delete Lambda |
| `email-pictures` | Stored pictures of emails and photos of contacts that nothing uses, a day after a first run set them aside | nothing; hosted environments keep them |
| `message-files` | Uploaded pictures, videos and sounds of deleted messages, and of attachments an edit took away, that nothing else uses | nothing; hosted environments keep them |

Two sweeps are not jobs here:

- Organization retention also erases documents that are not in trash, by an organization's
  own policy, and needs its own preview.
- Unused parts of Word files (`sha_cleanup_worker`, already a one-shot program). An upload
  skips parts that are stored, so a part whose last document goes during that upload can be
  erased while the new document needs it.

`documents` needs a `document_storage_service` that reads the `trashed_before` attribute.
An older one ignores it, and erases a document restored while its delete was queued. With
it the document is kept, but its purge event has already gone out: its activity history is
gone and search finds it again only after its next change. A restore in the moment between
the worker's two checks can also lose the document's properties.

### Pictures of emails and contact photos

The email service stores one copy of each picture and hands it to every mailbox that
receives it (`email_sfs_mappings`), so disconnecting a mailbox cannot erase pictures by
itself. `email-pictures` looks for each stored file in every email, contact, signature,
draft, chat message and profile picture, and takes those found nowhere:

1. The first run counts a shared file as `queued`: new emails stop getting it.
2. A run at least a day later erases it, if still nothing uses it.

So a disconnected mailbox's pictures are gone after two daily runs, and a picture that
another mailbox also has stays. Things to know before the first run:

- It reads every stored email, and an erasing run does so twice. Measured at about 40 µs an
  email with small bodies, so the default `--max-seconds` is enough for a few million. When
  the time is up before it has read them all, it changes nothing and fails: raise
  `--max-seconds` and run it apart from the other jobs.
- `held` counts rows whose file id can't be read; they are never erased.
- Rich documents and AI chats are not searched, by `email-attachments` either. A file
  pasted from an email into one of them stops loading once no email has it.
- A picture in a signature is loaded from the server by the people who received it, so it
  stops loading for them too.
- Copies made for one use before the email service recorded them (signature pictures read
  from the mailbox, pictures with an address over 2,000 characters) are in no table, and
  no job finds them.

Don't use `find_unused_sfs_ids` and `cleanup_unused_sfs` for this: they take contact
photos and signature pictures for unused.

### Files of deleted messages

Deleting a message deletes its attachment rows at once and records the uploaded files in
`comms_removed_files`. A forwarded message, a document or a profile may show the same file,
and the static file service can't tell. So `message-files` looks at a file a day later, and
erases it only when all of this holds:

1. A sender of the deleted messages uploaded it. A message can name any file.
2. No table names it. The columns come from the database's catalog, so a new one is
   searched too; the few tables that only record stored bytes are left out by name in
   `message_files/table_uses.rs`.
3. No document, whiteboard or description shows it, in trash or not. They are read from the
   sync service. One without content there was last edited while it was a stored object; it
   holds every file sent before that edit.

A file that fails the second or third is `held` and looked at again 30 days later; one that
fails the first is `held` in a preview and then forgotten, and stays. Things to know:

- It reads the whole database once, smallest tables first, and every document. An erasing
  run does so twice. When no file is due it reads nothing. When the time is up, or a service
  doesn't answer, it changes nothing and fails.
- Logs, exports and notifications that name a file hold it for as long as they exist.
- Earlier versions of a document, and files uploaded as documents (such as an HTML page)
  that load the file by its address, are not searched.
- Messages deleted before `comms_removed_files` existed are not recorded there, and their
  attachment rows remain, so their files stay. Files of a deleted channel, and pictures
  written into a message's text, are not recorded either.

## Preview

Without `--execute` the program only counts and lists. Its database sessions are
read-only, and it opens no connection to the event broker, the queues, or file storage.
`message-files` is the exception: its preview asks the static file service who uploaded a
file and reads documents from the sync service. It changes nothing in either.

```sh
data_cleanup chats documents projects crm-trash
data_cleanup chats --list 200 --json
```

`due` is everything that may be erased now. `held` is old enough but kept: a project with
an unexpired descendant, a link attempt whose identity link still has to be released, a
picture whose file can't be told, or an attachment copy or a deleted message's file that
something still shows.
The list has ids and dates, never names.

## Erase

```sh
data_cleanup chats documents projects crm-trash --execute --yes --limit 200
```

- `--limit` (500 by default) bounds each job per run, oldest first. A backlog drains over
  several runs. `link-attempts` clears its small tables whole.
- `--max-seconds` (600 by default) stops new items from starting.
- `--yes` is for a timer. Without it the program asks at a terminal and refuses anywhere
  else.
- Two erasing runs cannot overlap: the second exits with 3.
- The run stops when this machine's clock is over 5 minutes from the database's.
- One item's failure keeps that item for the next run and the others go on.

Erased data comes back only from a backup. Look at a fresh preview before the first run
with `--execute`, and start with a low limit.

| Exit code | Meaning |
| --- | --- |
| 0 | Everything the run tried worked |
| 1 | A job or an item failed; the log on stderr says which |
| 2 | Wrong arguments |
| 3 | Refused: not confirmed, or another run is erasing |

## Configuration

The program reads the variables the services use, each only by a job that needs it.

| Variable | Read by |
| --- | --- |
| `DATABASE_URL` | every job |
| `ENVIRONMENT` | every job with `--execute` |
| `KAFKA_BROKERS` | `chats`, `documents`, `projects`, `crm-trash` with `--execute` |
| the AWS settings | `documents` and `email-attachments` with `--execute` |
| `INTERNAL_AUTH_KEY` | `email-pictures` with `--execute`, to delete files from the static file service; `message-files`, in a preview too, for the static file and sync services |

The addresses of both services follow `ENVIRONMENT`; a self-hosted server sets
`OVERRIDE_STATIC_FILE_SERVICE_URL` and `OVERRIDE_SYNC_SERVICE_URL`.

## Timer

```ini
# data-cleanup.service
[Service]
Type=oneshot
EnvironmentFile=/etc/data-cleanup.env
ExecStart=/usr/local/bin/data_cleanup chats documents projects crm-trash --execute --yes --limit 200
TimeoutStartSec=20min

# data-cleanup.timer
[Timer]
OnCalendar=daily
RandomizedDelaySec=10min
Persistent=true

[Install]
WantedBy=timers.target
```

Add `email-pictures` and `email-attachments` as a second, later service of their own: both
read every email twice in an erasing run, and share `--max-seconds`. When it is too short
they erase nothing and exit with 1, every night. Give that service `--max-seconds 7200`
(the most allowed) and `TimeoutStartSec=130min`; at 40 µs an email that is about 45 million
emails for the two jobs together. `email-pictures` erases a picture only on a second run,
a day after the first.

`message-files` belongs in that service too, on days with little load: it reads every table.

Keep it clear of the backup's time, so a backup holds a day's data before its cleanup.
Disabling the timer stops all erasing; queued documents and attachments are still erased.
