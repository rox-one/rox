---
pr: 442
title: "fix(routines): count a free run's requests to every service"
date: 2026-12-31
area: "routines"
crates:
  - "ai_usage_core"
  - "ai_usage_outbound"
  - "ai_billing_outbound"
  - "ai_admission"
  - "agent_harness_core"
paths:
  - "crates/billing/ai_usage/outbound/src/request.rs"
  - "crates/billing/ai_usage/outbound/src/composition.rs"
  - "crates/billing/ai_billing/outbound/src/composition.rs"
  - "crates/billing/ai_admission/src/free_runs.rs"
  - "services/agent_harness_service/src/cognition/api/structured_completion.rs"
severity: internal
source: written
---

# fix(routines): count a free run's requests to every service

[#442](https://github.com/rox-one/rox/pull/442).

## Symptom

A free routine run may use $1 of AI. On a stand, 17 AI document edits of $0.30
each, made with a free run's credential, were all answered, and the run's spend
stayed at zero. AI edits of spreadsheets and canvases did the same.

## Root cause

Admission lets a request of a free run past the allowance by the run its
credential names. The recorder has to add the call to the same run, and it knew
the run only where a host wrapped it in `for_requests`. One host of several did:
the document storage service and the rest of the agent harness did not.

Where the recorder was wrapped, a turn of the agent loop still lost the run. It
records in a task of its own, which does not inherit the request's context, so
completions with tools, database questions and chat turns were recorded without
it. So was the choice of an agent's mode.

## Fix

- Every composed recorder names the session and the run of the request being
  handled (`ai_usage_outbound::request`), so a host can no longer forget to.
- Handlers that start an agent loop turn read what the request acts for before
  the turn starts (`UsageContext::for_request`), and the mode choice carries the
  request's context to its task.
- Code that a free run's agent runs calls with the session's credential. It is
  now admitted as the run's too, as its usage is recorded.

Admission still reads only what is already recorded, so calls made at the same
time can pass the bound together. Dictation asks for no admission, and its model
has no price: it is held by its own rate limit only.

## How it was found

A stand sent requests with a free run's credential to each service in turn.

## Prevention

What admits a call and what records it must read the same context. Test them
together: admit, record, and expect the next call to be refused.

## Prior art

- [#441](https://github.com/rox-one/rox/pull/441) counted a free run's spend with
  enforcement off and without a price, in the services that knew the run.
- [#439](https://github.com/rox-one/rox/pull/439) let free runs start without a
  consent to pay.
