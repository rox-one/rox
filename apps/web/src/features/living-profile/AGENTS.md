# The living profile (`/app/twin`)

## What it is

What the app has learned about the person, for that person only. «Twin» shows
how often its guesses about them come true, «Sign» draws every fact as a line,
«Sources» shows where facts come from and switches them.

## Scope

- Owns: the page, the sign around the avatar (`surfaces/avatar-sign.tsx`) and
  the Home widget (`surfaces/home-widget.tsx`).
- Not here: storage, consent and the nightly reading →
  `crates/accounts/person_profile`; what a bot proposes on its own →
  `crates/ai/routines/scheduled_action`.

## Gotchas

- `routes/routes.ts` loads `core/route.ts` at startup: keep heavy imports out.
- Nothing is read before «Start». Never add a source to `SUGGESTED_SOURCES`
  that reads what the person wrote to others: mail and chats need their own yes.
- Facts are private. Never put them into telemetry, page titles, toasts or
  another person's screen.
- Tailwind reads classes from `.tsx` files only: the colours of the areas stay
  in `components/area-tone.tsx`.
- The drawings are deterministic: the same numbers give the same lines. Where
  nothing was checked, the expected contour is not drawn, so that it does not
  look like a success.
- `predictions` in the overview are the newest 24 only; counts come from
  `accuracy`.

## Checks

- From `apps/web`: `just test src/features/living-profile`

## Related

- Docs: [`docs/agent-guide/living-profile.md`](../../../../../docs/agent-guide/living-profile.md)
