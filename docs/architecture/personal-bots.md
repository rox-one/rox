# Personal bots

The rules the server and the app keep for a person's own bots, by the code that
keeps them. What a bot is for its owner: [bots guide](../guides/bots.md). Which
skills it uses: [agent skills](agent-skills.md#which-skills-a-bot-may-use).

## The bot itself

`crates/ai/cloud_agents/bots`

- A personal bot is an agent a user owns on the built-in runtime
  (`models::is_personal_agent`). The `agent_configs_set_kind` trigger stores it
  in `agent_configs.kind` and copies it to `bots.personal`; never write either.
- A personal bot runs on `PERSONAL_BOT_MODEL`, whatever its row says.
  `Agent.default_model` is `None` for it: runtimes read `Agent::run_model`, and
  nothing sent to a client may name that model. `PUT` ignores a model or
  runtime for one, `PATCH` refuses it. So does a session: one asked for on
  another model opens on this one (`open_managed_session_steps`), a routine
  step's own model is dropped when it runs (and refused when a program saves
  one, `refuse_model`), and the in-memory runtime
  (`SessionState::fixed_model`) offers no model option, refuses a change and
  ignores the owner's plan. An API key saved for it is never used
  (`KeyedAgent::key_provider`), only shown and removed.
- An owner's personal bots have distinct handles, ignoring case, and at most
  `MAX_PERSONAL_BOTS` can be created. Every write that adds one or changes its
  handle goes through `pg_bots_repo/personal_bots.rs`, which holds a lock on
  the owner until it commits.
- Only its owner opens a session with a personal bot or prompts one, whatever
  channels it is in and whoever may edit the session: `persona_for_owner`,
  `open_managed_session_steps` and `ensure_may_drive` each check. Others with
  edit access may only stop a turn.
- "In person" is `rox_authorization_inbound::is_in_person`: the owner's own
  session with no program in it. An API key, an SDK or MCP token and an account
  manager's credential are a program's. Never decide it any other way.
- Only the owner in person changes a personal bot. A route or tool that changes
  a bot asks `proposals::BotChangeGate::hold_for_owner` first; `BotService`
  itself checks no caller. A program (`is_program_run`, and every bot, harness
  or internal credential and AI tool call) gets a proposal and a 403 or a tool
  error that says so. Team agents, and private agents on other runtimes, are
  never held back.
- A proposal applies only while its object has the version it was made against
  (`bots.updated_at` for an edit). Applying takes the same checks as the
  owner's own change; the limit and the handle are checked then, not before.
- An approved skill or routine change goes through the domain that owns it, as
  the owner in person (`outbound/src/approved_changes.rs`), so it meets the same
  plan limit, dry run and connection rules as a tap in the app. A route that
  refuses a program such a change answers 403 with `BotChangeProposed`.
- `KeyedPersonalBots` creates a bot under an id its caller chose, for installs
  that are repeated. Never take that id from a request.
- A program may pause a bot; only its owner resumes or deletes it. Anything
  with an effect outside the bot's own chat checks `lifecycle::BotPauses::is_paused`
  right before it acts, which is also true of a deleted bot.
- Deleting a user's own agent soft-deletes it and opens a `bot_deletions` row in
  one transaction; document storage then stops its runs, archives its chats and
  runs each `BotCleanupStep`, again every minute until all succeeded. A domain
  that stores something for a bot adds its step in
  `services/document_storage_service/src/bot_changes.rs`.
- `DefaultBots::ensure_default_bot` runs at signup and on `POST /bots/default`.
  The `default_bots` row, not the bot, says it was given: a deleted one stays
  deleted, and a chat unpinned after it finished stays unpinned.
- What the server writes to an owner (notices, `Action::summary`, the default
  bot's name) is in Russian or else English by one rule,
  `bots_outbound::owner_language::wording_of`: their own language, else their
  team's. It is written once, so a later change of language doesn't redo it. What
  is meant for the model stays English.
- What a personal bot does goes by its owner's action modes (`core/src/action_modes.rs`).
  Types of action, the fixed list left to the owner and the decision are
  `ai_toolset::action_policy`; a new tool or SDK write needs an entry there
  (`agent_harness_service`'s `action_modes` tests fail without one) or it is
  asked about every time. Tools ask in `agent_inmem`'s `OwnerApprovalGate`, code
  in `agent_correlation_inbound::propagate`, before the handler. A write whose
  handler refuses a bot's credential, such as bringing work in from another AI,
  is left to the owner (`OWNER_ONLY`): an approval would do nothing.
- Whatever starts or steers another agent, session or chat is
  `ActionClass::Asked`: no mode and no grant lets it through, because that agent
  has the owner's access and none of the modes. So is creating a skill. A new
  route or tool of either kind goes there.
- Work also reaches another agent without a call that says so, and
  `ActionModes::decide` asks about that as starting work, whatever was
  granted: a message or share that names an agent or goes to another agent's
  chat, and a workspace write that puts an agent in Assignees (the bot itself
  too), a task in a project assigned to an agent, or a template that assigns
  one. A new property or field that starts an agent goes there. An agent
  teammate has an account and access of its own and counts as a person.
- Behind that, `agent_trigger` starts no other agent for what a personal bot
  wrote or assigned unless its owner approved that very call: the approval rides
  on the event (`Event::owner_approved`), a mode or grant does not set it. So a
  bot's own answer that mentions an agent starts nobody. Document storage's
  built-in responder checks the same (`LocalBotPublisher`). An assignment refused
  there is answered in the task's discussion.
- "Do it if I asked" reaches only the owner's own addresses for mail, messages,
  the calendar and sharing: nobody decides on the server whom their words meant.
- An address Rox opens for a bot (`Action::opens_address`) can carry out what it
  read. In a turn the owner did not start it is asked about, unless the
  automation's trial opened that site (`web:host` in its grant). A company's
  domain is such an address: Rox looks the company up on its site. So is one the
  bot's browser opens or goes to; reading the page it is on is not. A new tool or
  route that takes an address needs an entry in `opened_address` or
  `requested_address`.
- A host that serves documents gives its action modes the bots' skill sets
  (`with_turned_off_skills`), or a bot uses a skill turned off for it by its id,
  and changes or copies any other without asking.
- Never cache modes or grants: a revoked grant stops the next action. An approval
  is for one digest, one time, 24 hours. The digest leaves out retry keys of
  Rox's own requests, and where a named element was on a page
  (`Action::place_fields`): a connected app's arguments all count. `Permit`s must
  pass `begin`, which records the action first.
- Only the owner in person widens a mode, revokes a grant or answers what a bot
  asks: an approval, a permission request, a question or a review. A route that
  takes such an answer calls `PersonalBotSessions::ensure_may_answer`. An API key
  may only cancel a held call. Agents that aren't personal take a key's answers.
- A prompt sent to a session any other way than by the owner in person runs, but
  its turn counts as a program's (`ControlPrincipal::at_personal_bot`): it does
  not unlock "do it if I asked" or opening addresses. So does what an agent, the
  bot itself included, wrote or assigned for the owner (`SessionOrigin::prompter`,
  `prompter_of`); for an agent that isn't personal it stays the person's turn
  (`thread_prompter`). A chat message does not
  carry its credential yet, so one posted with an API key still counts as the
  owner's own.
- What the profile shows its owner, the bot can read: a new setting goes into
  `ListAgents` (`core/src/personal_settings.rs`) or gets an SDK method. The
  model never does.

## Its browser

`crates/extensions/extension_packages/src/agent_browser` (the engine),
`services/document_storage_service/src/bot_browsers`,
`bots_core::{browser_access, browser_screens}`, `bots_outbound::browser_sessions`.
Turning it on and off: [bot browsers](../runbooks/bot-browsers.md).

- Without a Cloudflare account and token there is no runtime: no browser tools
  are listed and `GET /bots/{bot_id}/browser` says `available: false`. Logins
  are stored only with `BOT_BROWSER_LOGIN_KMS_KEY_ID`.
- The tools are found through tool search, not listed with every request. `RULES`
  in `bot_context.rs` names `browser-open` and says what to answer without it:
  keep that name in step with the tool's.
- The tools are the bot's own, not an extension's: `WithBotTools` adds them on
  the internal link agents get package tools through, for a session of a
  personal bot that isn't paused, whether or not its owner has
  `rox.agent-browser` installed. Never attach that package's tools to the
  platform's `ToolDispatcher`: they would go by an extension's grants, not by
  the bot's sites.
- Everything about an open browser is in Postgres, so any replica answers for
  it. The engine's record (`bot_browser_sessions.record`) is its own: other
  releases add fields to it, so write back what you read. Nothing else decides
  by its content.
- A browser gets its row, and money set aside under the lock runs are admitted
  under (`BotLimitKeeper::admit_browser`), before it opens. One a run opens
  takes from what that run's share has left after its spending and its other open
  browsers; any other from the owner's day, in a conversation too. It is closed
  when that money's time is up. An agent session has one browser at a time, by a
  unique index.
- A step (`browser_run`) says the page's host and the element's role and name.
  The owner approves it by these, a grant for it names the site (`web:host`), and
  `page.mjs` compares them with the page right before it acts. So reading the page
  again doesn't undo an approval. Never let a step act on anything the owner
  was not shown. While one waits for approval, `look_after` keeps its browser
  open, for as long as the money set aside for it lasts.
- Passwords, codes and payments are left to the owner by the patterns in
  `cloudflare/page.mjs`. They are only words, so some page will get past them:
  what still protects the owner is that they are asked and see the site and the
  element. Add a case to `page.patterns.test.mjs` with each change.
- The owner may take over through one instance while another takes a step. The
  record is read again when the step's turn comes (`may_act`), and a takeover
  answers only once this instance does nothing to the page. A takeover that
  fails has still stopped the bot: asking again finishes it.
- Browser time is `AiFeature::BotBackground` of the bot, and of the run that
  opened it. It is recorded in the transaction that notes how much was charged
  (`bot_browsers/charges.rs`), about every ten minutes and at the end, so an
  idle, crashed or closed browser is charged once. Never record it through a
  fire-and-forget `UsageRecorder`.
- A bot that asks its owner to take over ends its turn. A run waits as for an
  approval (`OwnerAnswer::AtBrowser`) and goes on when `bot_browser_requests`
  says it ended; a conversation is told once (`take_ended`). The limits of the
  wait and of the owner's turn are the engine's, kept by `look_after` in
  document storage every 30 seconds. A request still open after 95 minutes, as
  when nothing looks after browsers, counts as one nobody came for.
- On a protected site a browser opens blank, and the owner's app shows its screen
  all the same. The full view tells the server that they watch; the blank screen
  in the chat offers it (`onWatch`). The bot waits for
  it by a request of its own (`waits_to_be_watched`, ids that begin with
  `watch-`), which ends when they watch or the browser closes, and holds no
  site back.
- When nobody comes, the run ends as `RunHalted::NeedsLogin` (status `expired`)
  and `bot_browser_login_holds` keeps runs from opening a browser on that site.
  A hand-back lifts it. A conversation may still open one: that is how the
  owner gets to sign in.
- The screen, taking over and handing back need the owner in person; a program
  may see that a browser is open and close it. The screen's link is made per
  request and goes only into that response: never store it, log it, put it in a
  notice or give it to the bot. It shows one tab, so the session has a mark of
  the tab on screen (`tab`), and the app asks for a new link when it changes. The
  mark is a hash: a tab's own id stays in the engine.
- In a chat with the bot an open browser shows its screen at once, until the owner
  hides that browser or leaves the chat (`BrowserStatus` with `withRequests`):
  in a panel beside the chat where the pane is at least 900 px wide
  (`BrowserPanel`, mounted into `BesideChat`), in the row above the composer
  otherwise. It doesn't count as watching (`glance`) until the owner has
  control: a chat left open must not let a bot go on with a protected site.
  While the bot is at work the app looks for a new browser every 2 seconds.
- The screen needs a shell that lets another site load in a frame
  (`canFrameOtherSites`): a web browser, and the macOS and Windows apps, whose
  Chromium asks the navigation policy about the app's own page only. Linux and
  phones show none (`showsScreen`): WebKit asks about frames too, and the policy
  would open the link in the system browser.
- A site off the owner's list is asked for where the owner is: the step answers
  `StepEnd::WaitsForSite` and `proposals::ask_for_site` puts one card per site in
  the bot's chat, five at most. A conversation is told the answer once
  (`agent_session_id`, `told_at`); a run is refused and goes on without the site.
  Applying the card adds the site as the owner in person
  (`BotSiteChanges::allow_site`), so it meets the same checks as in the profile.
- Pausing or deleting a bot, removing a site and revoking a login close its
  browsers at once (`OpenBrowsers`). What fails then is caught by `look_after`
  for a pause, by the deletion's retries, and by the engine's own check before
  the next step.

## Its computer

`crates/extensions/extension_packages/src/bot_computer` (the host and the
tools), `services/document_storage_service/src/bot_computers`,
`bots_core::computer_screens`, `bots_outbound::computer_sessions`. What it shares
with the browser is in `bot_machines`. Turning it on and off:
[bot computers](../runbooks/bot-computers.md).

- Without `BOT_COMPUTER_E2B_API_KEY` no computer tools are listed and
  `GET /bots/{bot_id}/computer` says `available: false`. `RULES` in
  `bot_context.rs` names `computer-open` and says what to answer without it.
- It has no way out to the network, and that is why its steps need no approval
  (`SESSION` in `action_policy/tools.rs`). Never let it reach a site: a click by
  coordinates names neither the site nor the element, so the bot's list of sites,
  the owner's approvals and the rule for protected sites would all be got round.
  An allow list is no way either: with any domain on it E2B opens DNS too.
- A bot has one computer at a time, by a unique index, and only the agent session
  that turned it on uses it. It is off after ten idle minutes, when its money's
  time is up, 55 minutes at most, and when its bot is paused or deleted. E2B ends
  it three minutes later by itself. Everything on it is lost then.
- Money is set aside and charged as for a browser (`BotLimitKeeper::admit_computer`,
  `bot_computers/charges.rs`), from the same daily limit.
- **Never show a page that comes from a computer.** Its bot can change what the
  computer serves, and the page's scripts would run in the owner's app, which has
  a network. The app draws the screen itself, with noVNC in a sandboxed frame that
  may connect to that one computer (`browser/computer-screen.tsx`).
- Only the host's id is stored. The screen has one password to look and another
  to use it; both are made here, travel in the link's fragment and are replaced
  before a hand-back counts. Never store or log a link.
- While the owner has it the bot's steps are refused, and a step during which
  they had it gives no answer. Programs the bot started before go on, though, and
  could record what the owner does; what they leave on it the bot can read, the
  screen's passwords included. The app tells them not to type secrets there.
- Ports a computer serves are reachable from outside by whoever knows its id. The
  bot has no way to tell anybody that id without a step that needs approval.
- A create request whose answer is lost leaves a computer nobody knows of: not
  charged to anybody, and ended by E2B within 58 minutes.
- A picture of the screen goes to the model once (`PackageToolResult::shown`) and
  is kept nowhere. Only the host's own tools may show one.
- In the app it goes by the browser's panel and controls (`BrowserSource` with
  `machine: 'computer'`); `machine-words.ts` holds the words that differ.

## Its automations

`crates/ai/routines/scheduled_action`

- `enabled` is only what the owner wants. A personal bot's routine runs when it
  is on and `block_reasons` is empty: change those through `BotRoutines`, never
  by switching the routine off. Every poll, claim and event query checks both.
- Every paid run passes one gate, `BotLimitGate`: a personal bot's routine is
  held to its owner's daily limit (no consent, `enabled` never touched), any
  other to its sponsorship. Never call the sponsorship gate around it. So do
  the AI calls its code makes, in any service (`pg_routine_consents`). What a
  bot's run may spend is `scheduled_action_run.reserved_micros`, set under a
  lock on the owner; add a way to start a bot's run only through the gate.
- A run refused only because other runs reserved what is left
  (`BotLimitReached::Reserved`) is put off, not refused: `RunLog::postpone`
  forgets it, and its firing or events stay due after `postponed_until`. The
  events keep that their conditions were met (`condition_met`), so a retry costs
  no second check, and `CONDITION_RETRY_WINDOW` starts again. A run
  started by hand has nothing to keep and is refused, as is any run once the
  limit is really spent.
- Admins of a team can only lower the limit (`bot_team_limit`,
  `LimitSizes::resolve`), for the team or one member. The platform's sizes and
  the owner console's stay above theirs, whichever was set last.
- A personal bot's routine is saved off and awaiting a dry run, whoever saves
  it, and again whenever its steps or trigger change. A person's own successful
  trial of the current definition (`DefinitionDigest`) lifts that; a program's
  never does. In a dry run every outside action becomes a draft.
- A successful trial by the owner of a routine that is already on also grants
  what it showed, at once: nobody will switch it on for that. It only adds
  (`RoutinePermissions::allow_also`): a trial shows one case of what the routine
  does. For one that is off, switching it on grants what its trial showed in
  place of all it had (`allow`), and only the owner in person does either.
- A sub-routine's trial grants to the sub-routine. Its runs go by its parent's
  grants and its own (`BotRun::sub_routine`), its parent's never by its. A
  program that changes a sub-routine ends the sub-routine's own grants first.
- A sub-routine made in a run of a routine that was tried out, or that belongs
  to no bot, needs no trial of its own: its owner agreed to it with its parent
  (`Consent::WithParent`). One a bot makes gets that only while it asks nobody
  but that bot. Its actions still go by the modes. Detached from its parent, a
  bot's sub-routine is off and awaits a trial.
- A program may create a personal bot's routine and switch it off. All it
  leaves to the owner goes through `needs_owner` in
  `core/src/service/bot_binding.rs`.
- The owner's API key (`Requester::Credential`) is the owner for any other
  routine, its payment included, and a program for one that runs a personal bot
  (`runs_personal_bot`), also as one step of an old routine that belongs to no
  bot. It can't run such a routine by hand either. The service decides: the
  router can't tell which bots a routine asks.
- A bot's run that needs its owner's approval ends its turn and waits
  (`waiting_runs`): it holds its routine's slot without a process, goes on in
  the same session once answered, and expires without counting as a failure.
  What its steps did and what its code reads is kept with it (`RunSoFar`), so
  the code after its agent runs too, unless the routine was edited meanwhile:
  then the agent finishes and the run ends (`RoutineEdited`). A run whose
  process dies after it was taken up ends there, like any other: nothing it did
  is repeated.
- A bot's own initiative (`initiative`) isn't a routine. What it can't do is
  decided by its toolset (`READ_TOOLS` in the harness's
  `scheduling/initiative.rs`), never by action modes: add only tools that read.
  It looks once a day and after events, as its owner's plan says
  (`initiative/settings.rs`): what kinds it may bring, in which hours, how many
  looks a day.
- Events are the owner's notifications (`initiative_consumer.rs`), so what Rox
  doesn't tell the owner starts nothing, and neither does a bot's own message.
  Only the item's id waits (`bot_initiative_signal`), never what it says. A new
  notification type starts a look only once `SignalKind::of_notification` lists
  it.
- Only a person widens the plan; a program may only turn the initiative off. A
  new way to start a look is off for bots that were on before it (`on_events` in
  the migration's defaults).
- Each look spends from the owner's daily limit and stops at its warning. Keep
  the rest between looks and the daily count: without them a busy inbox starts
  a model run every few minutes.
- The owner answers each proposal under its message (`initiative/answers.rs`):
  do it, not now, or no more of this, of anything like it, or of its kind. Only
  a person answers. Something put off comes back without a model call, inside
  the owner's hours. "Do it" posts the owner's own message with the proposal's
  title only: the offer may quote somebody else's mail. Every look leaves a
  record with why it kept silent, shown in the bot's settings. Turning the
  initiative off keeps the refusals; deleting the bot deletes all of it.
- All bots of an owner share one pace (`initiative/pace.rs`): at most two
  messages a day. A bot with three unanswered in a row takes no looks after
  events until the owner writes to it. It is asked before a look, so that nothing is spent
  on a message that can't be sent, and again before posting. Settings name the
  same number (`MESSAGES_A_DAY` in `initiative-section.tsx`).
- The facts of a living profile go only into the request that chooses items
  (`request::choosing`), which answers with numbers or says why it brings
  nothing. That explanation is free text, kept in the log of looks for the owner
  and asked, not checked, to name no fact: never give it or the log to an
  ordinary turn or a bot's tool. Never give the facts to the request that
  writes: `bot_turn_context.rs` tells the bot its last proposal in every ordinary
  conversation, and those go through the gateway, whose providers may train on
  requests. A question is a message in the chat, so an ordinary turn may
  read it; an answer given under it goes to the profile only, and the card says so.
- A bot may ask its owner one question (`initiative/questions.rs`), only while
  their living profile is on. The request that writes proposals also gets up to
  twelve topics the profile knows nothing about, so a question costs no model
  call of its own. Across all bots: one a day, three in seven
  days, none while one from the last seven days is unanswered, and a topic is
  asked once ever. The topic is taken before the message is posted and given
  back when posting fails. A question is its own message, outside the two a day.
- The answer becomes a fact in the profile and is not kept with the question
  (`bot_initiative_question`). Turning the profile off deletes the questions;
  deleting a bot leaves only the topic, so that no other bot asks it again.
  Health, faith, politics, family and money are kept out by the list of topics
  and by the instructions, not by a check of the text.
- A look gives its model no tools. Code reads the owner's calendar, tasks, chats,
  mail and documents (`initiative/digest.rs`) and sends one short line for each;
  the model names up to four by number, and only then a second request gets
  their text and writes. A look after events opens what came and sends only the
  second. The model never sees an id: numbers become mentions afterwards. Each
  request is held to `REQUEST_TOKENS`, whatever there is to read.
- Looks and living profiles share the provider's limits
  (`private_budget.rs` in the harness): they queue for its tokens per minute,
  and each has its own part of the day. A look that finds no room is not taken
  and starts later. After raising the provider's plan, raise `MINUTE_TOKENS`
  and `DAY_TOKENS` there.
- Before a run does something outside Macro, call `RunLog::record_external_action`:
  a repeat of that firing then fails instead of doing it twice.

## Its turns

`crates/ai/sessions/agent_inmem`

- A personal bot's calls, native and remote, also go by its owner's action modes
  (`outbound/src/approval_gate/bots.rs`). Its questions are held with nobody as the
  requester, so they take no standing approval; what its code was refused is asked
  about after `ExecuteCode` ends (`ProgramApprovals`).
- One question has two records: the bot's action request, which the profile lists, and
  the held call, which the conversation shows. The call is held under the request's id
  (`hold_question`), and an answer to either ends both: a host that takes answers to
  requests gives its action modes the held calls (`with_held_calls`), or the turn goes on
  waiting. A call that ends without the owner's yes takes its request's approval back
  (`take_back`).
- A personal bot is told about itself before every turn (`domain::bot_context`, read by
  `agent_harness_service`'s `bot_turn_context`). What its owner may change any time rides on
  the request that first saw it, as documentation does; only its owner, the fixed rules and
  the memories are in the system prompt. Its turns get no opening line. Never put a model
  name, a secret or a link to a live screen there, and escape every name somebody typed.

## What it spends

`crates/billing/ai_usage`

- `for_bot_sessions` stamps `bot_id` on what a user-owned bot's agent session
  spends. While the session carries out a routine run, billable usage becomes
  `BotBackground` with the run's routine: it has the owner's daily limit for
  bots instead of the allowance, so it is never counted. A host that records
  sessions' usage wraps its recorder in it, inside `request::attributed`. `bot_id`
  has no foreign key: a deleted bot's spend stays in its owner's totals. Read
  bots' spend with `BotSpendReader`. Usage is recorded a little after it is
  spent, so a run that ended or began to wait keeps its session for
  `FOLLOW_UP_AFTER`; while it waits, the owner's own turn in it is chat at once.
- A release from before `BotBackground` can't read its rows: `query_usage`
  fails the whole owner cost report (`POST /ai-cost/usage`) on a feature it
  doesn't know. Nothing else there reads stored features back into the type.
  - Rolling out needs no special order: migrations first, as always, then the
    services. Only the instances not replaced yet fail the report, and only
    until they are; ask again then.
  - After rolling back, the report fails for every period with such rows.
    List the features it should cover in `features`: the rows are then left out
    before they are read. Don't rewrite or delete them: the daily limit counts
    them once the release is back. Roll back the services, never the migrations.

## Its code's requests

`crates/platform/telemetry/agent_correlation`

- `PersonalBot` is not a list: `propagate` asks `CorrelationState::program_actions`
  (the owner's action modes) before the handler, and a service without it only
  reads for such a credential. An allowed external action runs unscoped with
  `context::owner_allowed()` set; anything else keeps the scope. One the owner
  approved also has `context::owner_approved()`.
- A host that opens any address it is given has no action modes, so a personal
  bot's code gets none: such a host goes into `OPEN_ADDRESS_HOSTS`
  (`agent_harness_service`'s `code_mode.rs`), and out of its catalog in
  `CodeFor`. The SDK's services share one gateway, so its code always runs
  behind the proxy (`Egress::Proxied`), which holds each run to the services it
  was given, by path.
- A company's domain that a bot wrote is opened later to find its logo:
  `UnfurlCompanyMetadataResolver` opens only the registered name, so a
  subdomain carries nothing out.

## Bot templates

`crates/extensions/extensions`

A release with `botTemplate` in its manifest never becomes an install row.
Applying its `install` plan creates a bot of the person's own through
`BotTemplateInstaller` (`src/domain/bot_template.rs`) and records it in
`bot_template_origin`. A person has one bot per template: applying another plan
returns the bot they still have, unchanged (`changed: false`), and takes no
slot. A deleted bot can be installed again. People may own several copies made
before this rule; the oldest is returned.

- The plan always needs consent, and `apply` refuses a program with
  `program_cannot_consent` even when the consent row exists.
- The bot is written in the bot service's own transaction, so a run that did
  not commit deletes it: `apply` at once, `recover` after a crash. Both use the
  operation id as the bot id. A bot that was there before the run
  (`Progress::existing_bot`) is never deleted by either.
- Installs of one person run one at a time (`lock_bot_installs`), whichever of
  their profiles each plan is for.
- The origin keeps a digest per part. A part whose digest no longer matches was
  changed by the owner and is never preselected; a listed automation the bot
  lacks was deleted and is never offered again.

- `src/bot_template.rs`: `BotTemplate`, what a new bot starts with. It has no member for permission modes, memory, logins, history or an enabled automation, so decoding refuses them.

## The web app

`apps/web/src/features/agents-view`

- `views/agents-sidebar/my-bots-section.tsx` + `core/my-bots.ts`: the viewer's
  personal bots and external agents. Chat's circles share both; a bot's
  profile is `features/bot-profile`.
- A personal bot (`personal`) has no `default_model`: Rox chooses it. Never show
  or send one.

- `components/rail/bot-pin-strip.tsx` + `primitives/my-bots.ts`: the viewer's
  personal bots above the lists. Chat and Agents share a setup query per
  sign-in, including if an existing bot still needs its conversation and
  pin. The server opens all claimed chats before attempting pins. A ready
  response refreshes favorites, and the directory only if a chat was
  missing. Read-only observers never start setup. Touch pins show a
  favorite once, falling back to the bot row when no pin is visible.
- `features/bot-profile/browser/chat-browser.tsx` opens any profile tab
  directly from the owner's personal DM. Checking availability does not
  start a browser session. See [browser configuration](../runbooks/bot-browsers.md).
