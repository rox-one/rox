---
pr: 216
title: "fix(calls): write down what is said in calls, with its times"
date: 2026-12-28
area: "calls"
crates:
  - "call_core"
  - "call_outbound"
  - "transcription_service"
paths:
  - ".sqlx/query-310951f5c0ac3025f98cc8a551bcc41723623e4cedabdb5b8df82fcdd5321621.json"
  - ".sqlx/query-659f7b08b4c4036a0319a9db61be7e3d6720a7e6a10de6b6ada5fb5ad4925e99.json"
  - ".sqlx/query-ca27552b23a12e0f393626e162943372cbcdfa3ddd52c5aed5ff52eac3339c4b.json"
  - ".sqlx/query-f2ea520472c48cb750c63bde45b51215e85ed7eab71fdcbb7a297343072f8295.json"
  - "crates/comms/call/AGENTS.md"
  - "crates/comms/call/core/src/models.rs"
  - "crates/comms/call/core/src/ports.rs"
  - "crates/comms/call/core/src/service.rs"
  - "crates/comms/call/core/src/service/test.rs"
  - "crates/comms/call/core/src/service/test/recording.rs"
  - "crates/comms/call/outbound/src/pg_call_repo.rs"
  - "crates/comms/call/outbound/src/pg_call_repo/late_transcript.rs"
  - "crates/comms/call/outbound/src/pg_call_repo/late_transcript/test.rs"
  - "services/transcription_service/AGENTS.md"
  - "services/transcription_service/Dockerfile"
  - "services/transcription_service/requirements-light.in"
  - "services/transcription_service/requirements-light.txt"
  - "services/transcription_service/test_transcriber.py"
  - "services/transcription_service/transcriber.py"
severity: user-facing
source: written
---

# fix(calls): write down what is said in calls, with its times

[PR #216](https://github.com/rox-one/rox/pull/216)

## Symptom

On a self-hosted deployment a recorded call had no transcript of speech, live or
afterwards. The panel and the summary held only the chat messages.

## Root cause

The server dispatched the transcription agent, but no agent was running: the
repository only described running it on the vendor's cloud, and a dispatch that
nobody takes reports no error. Running it uncovered three more defects:

- Lines were stamped with the time the text arrived. The code took times from
  the model's word offsets, and Whisper through this plugin returns none.
- What a person said right before leaving was recognized but not posted, because
  the session refused new turns while closing. Had it been posted, the server
  answered 404: the call was already archived.
- Speech without a pause was cut off at 60 s by the voice detector's buffer.

## Fix

The agent splits speech itself, takes times from the voice detector, and posts
each utterance on a task that outlives the session. The server adds a line that
arrives within 10 minutes of a session's end to the call's record, and the
summary waits 10 s for them. The agent can be built without voice embeddings, so
it fits a small server. It no longer uploads a session recording to the vendor's
cloud or logs what people said.

## How it was found

User report, then the server's logs and a local LiveKit server with synthetic
speech.

## Prevention

`test_transcriber.py` covers times, last words, long speech and logs;
`late_transcript/test.rs` and `recording.rs` cover lines after the end of a call.
Nothing yet alerts when a dispatched agent never joins.

## Prior art

None found.
