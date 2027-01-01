# person_profile_core

The domain: models, ports and services. No I/O. Family guide: [`person_profile`](../AGENTS.md).

## Map

- `models`: Domain models: areas, topics, facts, predictions and progress.
- `ports`: Ports (trait contracts) for the living profile domain.
- `progress`: What facts and predictions add up to: accuracy, level, gaps, growth.
- `reading`: How a profile fills itself once a day: `plan` builds the model's input and checks its answer.
- `service`: Living profile service implementation.
