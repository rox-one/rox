# person_profile_outbound

The outbound adapters behind the core's ports: storage, queues and external clients. Family guide: [`person_profile`](../AGENTS.md).

## Map

- `pg_person_profile_repo`: PostgreSQL implementation of the `PersonProfileRepo` port.
- `pg_profile_readings`: PostgreSQL implementation of the `ProfileReadings` port: claiming a due profile and storing a read.
- `pg_traces`: PostgreSQL implementation of the `Traces` port: what the person did in the app. Reads tables of other domains, as Soup does, always by the person's own id.
