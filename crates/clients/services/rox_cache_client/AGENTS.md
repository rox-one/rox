# rox_cache_client

Redis-backed rate limiters for auth-adjacent flows (login codes, account creation,
passwordless, verification emails) and the `auth` cache helpers, including the
single-use mobile login sessions behind sign-in session codes and the single-use
records of desktop and passkey sign-ins (`sign_in_grants`). One module per limiter,
each behind its own Cargo feature; add a new one to `all` if it should ship by default.
General Redis operations → `rox_redis`.

## Checks

- `just rust-test -p rox_cache_client`: the `auth` and `sign_in_grants` tests need Redis, CI's on
  `127.0.0.1:6379` or `REDIS_URL`.

## Gotchas

- Code that must keep a key out of its errors (keys holding a session code or an email)
  calls `redis` directly: `rox_redis` names the key in its error context.
