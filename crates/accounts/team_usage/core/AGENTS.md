# team_usage_core

The domain: models, ports and services. No I/O. Family guide: [`team_usage`](../AGENTS.md).

## Map

- `models`: Domain models for a team's usage.
- `report`: The chosen period, and the report of it by person, day and resource.
- `recent`: The last day, week or month, in hours or days, for one person or a team.
- `ports`: Ports (trait contracts) for the team usage domain.
- `service`: Team usage service implementation; `service/consumption` decides who gets the report,
  `service/recent` who gets the recent one.
