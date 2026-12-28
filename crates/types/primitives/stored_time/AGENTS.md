# stored_time

## What it is

`StoredTime`: a UTC instant in whole microseconds, as a Postgres `timestamptz`
keeps it, so a value written and read back is the same value.

Use it for a time that is stored and later compared for equality, hashed or
signed. A raw `Utc::now()` has nanoseconds: once stored it no longer equals
itself, and a digest over it no longer matches.

- `StoredTime::floor` for a clock reading or a database row.
- `StoredTime::try_from` (and serde) for input that must already be exact:
  it refuses finer times instead of changing them.
- No I/O here: an adapter binds `.get()`.

## Checks

- `just rust-test -p stored_time`
