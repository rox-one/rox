---
pr: 383
title: "fix(kb): find uploaded PDF, mail and text files by their words"
date: 2026-12-30
area: kb
crates:
  - "email_service"
  - "email_utils"
  - "kb_core"
  - "web"
paths:
  - ".github/workspace-dep-closures.json"
  - "Cargo.lock"
  - "apps/web/src/features/kb/context/KbContext.tsx"
  - "apps/web/src/features/kb/core/file-capture.test.ts"
  - "apps/web/src/features/kb/core/file-capture.ts"
  - "apps/web/src/features/kb/queries/pdf-text.ts"
  - "crates/documents/kb/core/Cargo.toml"
  - "crates/documents/kb/core/fixtures/printed.pdf"
  - "crates/documents/kb/core/src/extractor.rs"
  - "crates/documents/kb/core/src/extractor/eml.rs"
  - "crates/documents/kb/core/src/extractor/pdf.rs"
  - "crates/documents/kb/core/src/extractor/test.rs"
  - "crates/documents/kb/core/src/service.rs"
  - "crates/email/email_utils/AGENTS.md"
  - "crates/email/email_utils/Cargo.toml"
  - "crates/email/email_utils/src/lib.rs"
  - "crates/email/email_utils/src/mime.rs"
  - "crates/email/email_utils/src/mime/test.rs"
  - "docs/agent-guide/kb.md"
  - "services/email_service/Cargo.toml"
  - "services/email_service/src/api/email/inbound.rs"
  - "services/email_service/src/inbound_mail.rs"
severity: user-facing
source: written
---

# Find uploaded PDF, mail and text files by their words

[#383](https://github.com/rox-one/rox/pull/383)

## Symptom

A PDF added to the Knowledge Base could not be found by what it says: search
kept a few thousand characters of font codes instead. Mail in another language
showed `=?UTF-8?B?…?=` as its subject and broken letters as its text. A text
file saved as UTF-16 answered 500, and one in an older encoding was damaged
before it was uploaded.

## Root cause

The extractor read files with hand-written scanners. The PDF one took every
`(...)` string as text, but an embedded font numbers its glyphs itself, so the
strings hold glyph numbers. When it found nothing it saved the file's raw
lines. The mail one split headers and parts itself and knew neither encoded
headers nor charsets. Text was read as UTF-8 whatever it was, and a zero byte
in it is refused by PostgreSQL. The tests used PDFs that no program writes, so
they passed.

## Fix

- The web app reads a PDF with pdf.js, in a worker of its own and for at most 20
  seconds, and sends the text with the file. The server keeps its scanner only
  for a PDF without embedded fonts and saves nothing for the rest.
- Mail is parsed with `mailparse` through the helpers `email_service` already
  had, now in `email_utils`.
- Files keep their bytes, UTF-16 is decoded by its byte order mark, and zero
  characters are dropped from extracted text and refused in typed fields.
- Extraction runs on the blocking pool, two files at a time.
- The check before `mailparse` also counts the ends of encoded words and limits
  the decoded headers that carry parameters. Without that a crafted letter could hold a
  thread for hours, in `email_service` too.

## How it was found

Reading the merged Knowledge Base change, then adding a PDF printed by a
browser. Two independent reviews of the first version of this fix found the
memory and time problems: that version parsed PDFs on the server, where one
small file could take tens of gigabytes.

## Prevention

- `fixtures/printed.pdf` is a real browser print with embedded fonts.
- Tests cover encoded mail, UTF-16, a scan, 300,000 links, a page of unclosed
  scripts, and letters built to be slow.
- Parsers of formats like PDF stay out of the services that answer requests.

## Prior art

- [#33](https://github.com/id-2/0-macro/pull/33): inbound mail had the same
  hand-written parser and got `mailparse` with a cost check. The Knowledge Base
  kept its own copy of the old approach.
