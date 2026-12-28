# First-party names

`protected.json` lists the names that people and teams cannot take: public
service labels, site paths, mail roles and protected brand spellings. It also
holds short names that today's handle grammar does not permit. Adding an entry
grants no DNS, delivery, login, membership or billing rights.

Edit the sorted array and run
`python3 checks/checks/python/rox_namespace.py --write` from the repository root.
The same command without `--write` fails when the generated Rust or TypeScript
copy is stale.

- New names, of people and of teams, go through `MailboxHandle::parse_claim`.
- Existing profiles, invites, mail delivery and SSO reconciliation read through
  `MailboxHandle::parse` or `parse_normalized`. Those keep the exclusions that
  were there before this list, so nobody loses a name they already have.
- The claim transactions check ownership again for handles parsed earlier.

The list does not change the database. A protected name that somebody already
owns stays theirs. Check for owners before giving a name to a site path or a
mail role.
