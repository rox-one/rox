# account_manager

Lets an agent account manage a person's account: one side asks in their DM, the
other approves (activating the grant), the agent acts by delegation, the
managed account revokes it. Status changes in `pg_account_manager_repo.rs` are
single conditional writes, so races resolve in the database. Layers: [`core`](core/AGENTS.md), [`inbound`](inbound/AGENTS.md), [`outbound`](outbound/AGENTS.md).

Not here: authenticating with a manager credential → `rox_authorization`
(`CredentialOrigin::AccountManager`, `AccountHolderOrInternal`); the card UI →
`apps/web/src/features/account-manager`.

## Checks
- `just rust-test -p account_manager_core -p account_manager_inbound -p account_manager_outbound --all-features`.

## Gotchas
- Asking, approving and accepting refuse an agent's program
  (`rox_authorization::is_program_run`, 403): approval lets another account
  act as this one. An agent asks with its own API key, which signs no agent;
  declining, revoking and reads stay open to programs.
- A manager's credential (legacy key or delegation) is an agent's program,
  never the person: person-only guards refuse it, sends and creates need a
  quoted `userConfirmation`, responses hide sign-in emails.
- The manager is always an agent teammate, managing one account and never
  managed unless multiple account management is on ([`core`](core/AGENTS.md)).
  The side that didn't ask responds: a managed person needs their own session (`CallerSignIn::PersonalSession`), an agent its own API key.
- A manager must be the agent teammate (`team_agents`) of a team the person
  is on (`share_team`), checked at request, approval and accept. When either
  leaves, `rox_authorization` stops the credential at once, and the grant's
  next read, approval or accept revokes it (`settle`).
- Grant reads carry `managerProfile` (team, creator), not just a name.
- No credential is issued: approval activates the grant, and the agent sends
  its own user API key plus `x-macro-account-manager-grant: <grant id>` (not a
  secret, every DM card has it): the key proves the caller.
- Status changes record grant events ([`outbound`](outbound/AGENTS.md));
  history and activity answer only the person's session.
- Every route here and every `AccountHolderOrInternal` route refuses a
  manager, as must a new route that mints a credential, changes sign-in or
  deletes the account. The card reads all but the grant id from the server.
- A grant reaches only its `scopes` (`account_manager_scope`): asked for
  (default all but `mail_send`), chosen by the person on approve.
- The credential also stops, unrevoked and for everything, while the person
  keeps any email or document from the agent
  (`docs/design/agent-object-access.md`).
- Revocation stops the credential at once but undoes nothing: lasting,
  money-moving or permanent routes refuse a manager (`NotAccountManager`) and
  are `NEVER` in the scope catalog. Expiry, renewal, limits,
  team switch: [`core`](core/AGENTS.md).
