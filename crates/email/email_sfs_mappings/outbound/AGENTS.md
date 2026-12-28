# email_sfs_mappings_outbound

The Postgres adapter behind the core's port. Family guide: [`email_sfs_mappings`](../AGENTS.md).

## Map

- `PgSfsMappings` (`lib.rs`): implements `SfsMappingStore` and `SfsMappingCleanup`; failures are `Error::Internal`.
- `mappings`: the queries, named as the port's methods.
- `cleanup`: the clean-up's queries, named as its port's methods.
