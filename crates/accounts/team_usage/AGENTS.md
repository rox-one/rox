# team_usage

What each person on a team has used, served by authentication_service:

- `GET /team/usage`: the last 30 days of AI tokens, agent sessions and routine
  runs, disk space, and which model accounts of their own they connected.
- `GET /team/consumption?from&to`: calls, tokens and cost over chosen UTC days,
  by person, day and resource. For the owner only.
- `GET /team/consumption/recent?window=24h|7d|30d`: the team's last hours or
  days, by hour or day, resource and person. For the owner only.
- `GET /user/consumption?window=24h|7d|30d`: the same for the caller alone, on
  every team and on none.

Layers: [`core`](core/AGENTS.md), [`inbound`](inbound/AGENTS.md), [`outbound`](outbound/AGENTS.md).

## Gotchas

- Admins and the owner get everyone on their own team; any other member gets
  only themselves. The service decides from the receipt, so a route can't widen it.
- Numbers only. Never add prompts, session names, file names, keys or account
  addresses: a connected model is reported as connected, nothing else.
- The team's included AI and credit balance belong to its payer and come from
  `GET /ai-billing/summary`. The report's cost is model prices, not a bill.
- `/team/consumption` takes no team: it is the caller's own, so there is no id to
  get wrong. Admins are refused, and so is every program or agent credential.
- `/user/consumption` answers about the signed-in person and takes no person's
  id. Programs and agents are refused there too.
- A recent window ends now, not at a day's end, so its first step is partial.
  Steps nothing was used in are left out; the web app fills them in.
- A call counts for a team only while its caller was on it, by
  `owner_team_membership_history`. That table starts with migration
  20261215041100, so nothing earlier is counted; former members stay listed.
- A call without a price is `unpricedCalls`, never a cost of zero. Calls paid
  with a person's own key are `ownKeyCalls` and outside the cost, but the mark is
  lost when the key is deleted.
- Days, resources and members must each add up to the team's total.
- A report reads `ai_usage` live, so in each server process a team has one report by
  period and one recent report running at a time, for at most 366 days and 15 seconds a query.
- Calls an agent teammate makes are recorded under the person who created it.
