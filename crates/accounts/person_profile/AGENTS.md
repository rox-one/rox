# person_profile

A person's private living profile: facts about them in twelve areas, what each
rests on, what the app expects them to do and how often that comes true.
Served at `/user/living-profile` by authentication_service. Layers:
[`core`](core/AGENTS.md), [`inbound`](inbound/AGENTS.md), [`outbound`](outbound/AGENTS.md).

## Gotchas

- Only the person reads and changes their profile, plus the assistant that
  works for them (`PersonProfileService::briefing`, `tell`). It is not the
  professional profile of `crates/ai/primitives/memory`, which teammates see.
- No `person_profile` row means off. Nothing is read or stored before the
  person switches it on, and stopping deletes every row below it.
- Switching a source off deletes its evidence and the guesses that rest on
  nothing else. Whatever stores new facts must lock the `person_profile` row
  and drop evidence from sources that are no longer allowed.
- `agent_harness_service` fills due profiles every five minutes
  (`cognition/profile_schedule.rs`): a few minutes after the start, then at 4 in
  the morning where the person is. The kill switch of memory pauses it too. A
  source that fails is read from the same moment next time.
- One read must fit the provider's tokens per minute, answer included
  (`reading/plan.rs`, `ROOM`). The rest is read five minutes later; only the
  last part judges and predicts.
- Only a provider that may not train on requests reads a profile
  (`private_structured_completion` of `agent_loop`). When it cannot, the read
  waits for the next try. Never give it another model as a fallback: people
  agreed to this one.
- A forgotten fact keeps its text, only so that it is not learned again. Never
  show it as known and never send it to an assistant.
- Topics, sources and the other stored names are the enums' camelCase names:
  rename none of them. A reader leaves out topics and sources it does not know.
- Guesses fade when read, not in the database: compare stored confidence only
  with stored confidence.
