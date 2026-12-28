//! Database sessions: read-only for a preview, and one erasing run at a time.

use std::str::FromStr;

use chrono::{DateTime, Utc};
use rootcause::prelude::{Report, ResultExt as _};
use sqlx::{
    PgConnection, PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};

use crate::domain::Mode;

/// Held for the whole of an erasing run ("dataclea").
const RUN_LOCK: i64 = 0x6461_7461_636c_6561;

/// Connection options for a run. A preview's sessions refuse writes, so a
/// mistake in a query cannot erase anything.
pub fn options(database_url: &str, mode: Mode) -> Result<PgConnectOptions, Report> {
    let options = PgConnectOptions::from_str(database_url)
        .context("DATABASE_URL is not a Postgres URL")?
        .application_name("data_cleanup")
        .options([
            ("statement_timeout", "60000"),
            ("lock_timeout", "5000"),
            ("idle_in_transaction_session_timeout", "120000"),
        ]);
    Ok(match mode {
        Mode::Preview => options.options([("default_transaction_read_only", "on")]),
        Mode::Erase => options,
    })
}

/// A small pool over `options`.
pub async fn connect(options: PgConnectOptions) -> Result<PgPool, Report> {
    Ok(PgPoolOptions::new()
        .max_connections(4)
        .connect_with(options)
        .await
        .context("could not connect to db")?)
}

/// The database's clock, so a wrong clock on this machine erases nothing early.
pub async fn now(pool: &PgPool) -> Result<DateTime<Utc>, Report> {
    Ok(sqlx::query_scalar!(r#"SELECT clock_timestamp() AS "now!""#)
        .fetch_one(pool)
        .await
        .context("could not read the database's clock")?)
}

/// Take the run lock for as long as `connection` lives. `false` when another
/// erasing run holds it.
pub async fn lock_run(connection: &mut PgConnection) -> Result<bool, Report> {
    Ok(
        sqlx::query_scalar!(r#"SELECT pg_try_advisory_lock($1) AS "locked!""#, RUN_LOCK)
            .fetch_one(connection)
            .await
            .context("could not take the run lock")?,
    )
}

#[cfg(test)]
mod test;
