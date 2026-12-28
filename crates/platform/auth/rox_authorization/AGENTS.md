# rox_authorization

Turns user, bot, internal-service, harness and user-API-key credentials into a
principal with `CredentialOrigin` and signed attribution.
Read the `src/lib.rs` table of principals per `AuthorizationPolicy` before
choosing or adding an extractor. Whether a principal may act on an entity is
the calling domain's entity-access receipt. Layers: [`core`](core/AGENTS.md), [`inbound`](inbound/AGENTS.md), [`outbound`](outbound/AGENTS.md).

## Gotchas
- Never assume a session: `validate_credential` and `authorize_identity` have
  no defaults, and personal-session-only capabilities test `origin == Session`
  with no agent attribution, never headers.
- Routes where only a person may decide, answer or approve, or that return a new
  credential's secret, admit only `Person` (`is_program_run`); sign-in routes answer `PROGRAM_SIGN_IN_REFUSAL`. Routes
  that only ask a program to confirm use `is_agent_run`, which skips owner
  routine steps. The program header alone never holds.
- What only a personal bot's owner may do asks `is_in_person`: their own session,
  no program in it. An API key or SDK token passes `is_program_run`, not this.
- An account manager is the managed account with origin `AccountManager`
  and attribution `AccountManager` (never `Person`: both `is_program_run` and
  `is_agent_run` count it), via the agent's own user API key plus
  `ACCOUNT_MANAGER_GRANT_HEADER` (delegated; `request_is_program` says program
  with no lookup) or a legacy manager key. Key on the origin, never the header;
  a grant the key can't act through is 401, never the key's own account. Code
  reading the key raw must refuse the header.
- A routine step running as its owner signs only `routine_id`: never test
  `agent_id` alone for "is this a person". An artifact's page signs
  `artifact_id`, which `attribution()` reads first as `Artifact`; both
  `is_program_run` and `is_agent_run` count it.
- Use `AccountHolderOrInternal` on anything that mints credentials, changes
  sign-in, deletes the account or changes its managers: it excludes account
  managers and scoped Macro API tokens (`agent_scope` or `artifact_id`).
- Wrap the policy in `NotAccountManager<_>` (or call `refuse_account_manager`)
  on anything that outlasts a manager's revocation (webhooks, public links,
  access grants, invites, devices, connectors, bots, owner routines), moves
  money, or can't be undone: 403 by origin.
- A manager credential is held to its grant's scopes
  ([`inbound`](inbound/AGENTS.md)); the grant conditions sit in one lookup
  ([`outbound`](outbound/AGENTS.md)).
- Read the credential only via `rox_auth::credential::request_credential`;
  conflicting explicit ones are 400 (an ambient cookie isn't one).
- A valid principal the policy refuses is 403.
- Spans record `auth.credential` and opaque `auth.principal_id`, never the
  user id (an email) or its hash.
- Bot and user-API-key authorizers are required (`No*Authorizer` opts out);
  RoxDB services wire the `Pg*` ones.
