# email_sfs_mappings_core

The `SfsMappingStore` and `SfsMappingCleanup` ports. No I/O. Family guide: [`email_sfs_mappings`](../AGENTS.md).

## Map

- `SfsMappingStore` (`lib.rs`): reads and records source to static-file URL mappings.
- `SfsMappingCleanup` (`lib.rs`): pages rows, retires mappings and forgets erased copies.
