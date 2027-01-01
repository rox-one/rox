//! PostgreSQL implementation of the [`Traces`] port: what the person did in
//! the app, from the activity log and the tables it names.
//!
//! Each query starts from rows that carry the person's own id and takes only
//! names they worked on and words they wrote. All of them are bounded by the
//! window, by a row limit and by a statement timeout.

#[cfg(test)]
mod test;

use chrono::{DateTime, Utc};
use sqlx::{PgPool, Postgres, Transaction};

use person_profile_core::models::Source;
use person_profile_core::reading::models::{Claim, Trace};
use person_profile_core::reading::ports::Traces;

/// The most of the person's own actions one query looks at.
const MAX_ACTIONS: i64 = 2000;
/// The most traces one query returns.
const MAX_TRACES: i64 = 100;
/// The most channels whose messages are read, and the most messages of each
/// that are looked through for the person's own.
const MAX_CHANNELS: i64 = 20;
const MAX_CHANNEL_MESSAGES: i64 = 1500;

/// A moment window of one person, for one read.
struct Window<'a> {
    user_id: &'a str,
    time_zone: &'a str,
    since: DateTime<Utc>,
    until: DateTime<Utc>,
}

/// The part of the app a document trace comes from.
#[derive(Clone, Copy, PartialEq, Eq)]
enum Documents {
    Tasks,
    Others,
}

/// PostgreSQL-backed traces of every source but mail, which is not stored
/// here: for it and for the person's own word there are none.
#[derive(Debug, Clone)]
pub struct PgTraces {
    pool: PgPool,
}

impl PgTraces {
    /// Create the reader backed by the given connection pool.
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

type Found = Result<Vec<Trace>, sqlx::Error>;

/// The documents or tasks the person worked on, one trace each.
async fn documents(
    transaction: &mut Transaction<'_, Postgres>,
    window: &Window<'_>,
    kind: Documents,
) -> Found {
    let rows = sqlx::query!(
        r#"
        WITH own AS MATERIALIZED (
            SELECT entity_id, action, occurred_at
            FROM activity_events
            WHERE actor_id = $1
                AND actor_id LIKE 'macro|%'
                AND agent_correlation_id IS NULL
                AND action <> ALL (ARRAY['opened', 'appearance_changed'])
                AND occurred_at >= $2
                AND occurred_at < $3
                AND entity_type = 'document'
            ORDER BY occurred_at DESC
            LIMIT $5
        ),
        touched AS (
            SELECT
                entity_id,
                count(*) AS actions,
                string_agg(DISTINCT action, ', ') AS what,
                max(occurred_at) AS last_at
            FROM own
            GROUP BY entity_id
        )
        SELECT
            document.name AS "name!",
            touched.actions AS "actions!",
            touched.what AS "what!",
            touched.last_at AS "last_at!"
        FROM touched
        JOIN "Document" document ON document.id = touched.entity_id
        LEFT JOIN document_sub_type kind ON kind.document_id = touched.entity_id
        WHERE document."deletedAt" IS NULL
            AND COALESCE(kind.sub_type = 'task', FALSE) = $4
        ORDER BY touched.last_at DESC
        LIMIT $6
        "#,
        window.user_id,
        window.since,
        window.until,
        kind == Documents::Tasks,
        MAX_ACTIONS,
        MAX_TRACES,
    )
    .fetch_all(&mut **transaction)
    .await?;
    let source = match kind {
        Documents::Tasks => Source::Tasks,
        Documents::Others => Source::Documents,
    };

    Ok(rows
        .into_iter()
        .map(|row| Trace {
            source,
            at: row.last_at,
            detail: format!("{}; {} actions", row.what, row.actions),
            text: row.name,
        })
        .collect())
}

/// When the person was active, one trace for each of their days.
async fn days(transaction: &mut Transaction<'_, Postgres>, window: &Window<'_>) -> Found {
    let rows = sqlx::query!(
        r#"
        SELECT
            max(occurred_at) AS "last_at!",
            count(*) AS "actions!",
            to_char(min(occurred_at AT TIME ZONE $4), 'HH24:MI') || '–'
                || to_char(max(occurred_at AT TIME ZONE $4), 'HH24:MI') AS "hours!"
        FROM activity_events
        WHERE actor_id = $1
            AND actor_id LIKE 'macro|%'
            AND agent_correlation_id IS NULL
            AND action <> ALL (ARRAY['opened', 'appearance_changed'])
            AND occurred_at >= $2
            AND occurred_at < $3
        GROUP BY (occurred_at AT TIME ZONE $4)::DATE
        ORDER BY 1 DESC
        LIMIT $5
        "#,
        window.user_id,
        window.since,
        window.until,
        window.time_zone,
        MAX_TRACES,
    )
    .fetch_all(&mut **transaction)
    .await?;

    Ok(rows
        .into_iter()
        .map(|row| Trace {
            source: Source::Tasks,
            at: row.last_at,
            detail: format!(
                "first and last action in the app that day; {} actions",
                row.actions
            ),
            text: row.hours,
        })
        .collect())
}

/// The time the person logged on tasks.
async fn logged_time(transaction: &mut Transaction<'_, Postgres>, window: &Window<'_>) -> Found {
    let rows = sqlx::query!(
        r#"
        SELECT document.name AS "name!", entry.minutes, entry.created_at
        FROM time_entry entry
        JOIN "Document" document ON document.id = entry.task_id
        WHERE entry.user_id = $1
            AND entry.entry_date >= ($2::TIMESTAMPTZ)::DATE - 7
            AND entry.created_at >= $2
            AND entry.created_at < $3
            AND document."deletedAt" IS NULL
        ORDER BY entry.entry_date DESC, entry.id DESC
        LIMIT $4
        "#,
        window.user_id,
        window.since,
        window.until,
        MAX_TRACES,
    )
    .fetch_all(&mut **transaction)
    .await?;

    Ok(rows
        .into_iter()
        .map(|row| Trace {
            source: Source::Tasks,
            at: row.created_at,
            detail: format!("logged {} minutes on a task", row.minutes),
            text: row.name,
        })
        .collect())
}

/// Meetings that took place and that the person has not declined. Private
/// ones are left out.
async fn meetings(transaction: &mut Transaction<'_, Postgres>, window: &Window<'_>) -> Found {
    let rows = sqlx::query!(
        r#"
        SELECT
            event.title,
            occurrence.starts_at AS "starts_at!",
            (EXTRACT(EPOCH FROM occurrence.ends_at - occurrence.starts_at) / 60)::BIGINT
                AS "minutes!",
            cardinality(event.recurrence_lines) > 0 AS "recurs!"
        FROM calendar_event_occurrences occurrence
        JOIN calendar_events event ON event.id = occurrence.event_id
        WHERE occurrence.owner_id = $1
            AND NOT occurrence.is_cancelled
            AND occurrence.timed_span && tstzrange($2, $3)
            AND occurrence.starts_at >= $2
            AND event.status <> 'cancelled'
            AND event.visibility NOT IN ('private', 'confidential')
            AND NOT EXISTS (
                SELECT 1 FROM calendar_event_attendees attendee
                WHERE attendee.event_id = event.id
                    AND attendee.is_self
                    AND attendee.response_status = 'declined'
            )
        ORDER BY occurrence.starts_at DESC
        LIMIT $4
        "#,
        window.user_id,
        window.since,
        window.until,
        MAX_TRACES,
    )
    .fetch_all(&mut **transaction)
    .await?;

    Ok(rows
        .into_iter()
        .map(|row| Trace {
            source: Source::Calendar,
            at: row.starts_at,
            detail: format!(
                "{} of {} minutes",
                if row.recurs {
                    "recurring event"
                } else {
                    "event"
                },
                row.minutes
            ),
            text: row.title,
        })
        .collect())
}

/// What the person asked agents and the assistant to do.
async fn agents(transaction: &mut Transaction<'_, Postgres>, window: &Window<'_>) -> Found {
    let rows = sqlx::query!(
        r#"
        WITH own AS MATERIALIZED (
            SELECT entity_type, entity_id, max(occurred_at) AS last_at
            FROM activity_events
            WHERE actor_id = $1
                AND actor_id LIKE 'macro|%'
                AND agent_correlation_id IS NULL
                AND action <> ALL (ARRAY['opened', 'appearance_changed'])
                AND occurred_at >= $2
                AND occurred_at < $3
                AND entity_type IN ('agent_session', 'chat')
            GROUP BY entity_type, entity_id
            ORDER BY last_at DESC
            LIMIT $4
        )
        SELECT session.name AS "name!", own.last_at AS "last_at!", TRUE AS "is_agent!"
        FROM own
        JOIN agent_session session ON session.id = own.entity_id::UUID
        WHERE own.entity_type = 'agent_session'
            AND session.owner_id = $1
            AND session.visibility <> 'hidden'
        UNION ALL
        SELECT chat.name, own.last_at, FALSE
        FROM own
        JOIN "Chat" chat ON chat.id = own.entity_id
        WHERE own.entity_type = 'chat'
            AND chat."userId" = $1
            AND chat."deletedAt" IS NULL
        ORDER BY 2 DESC
        "#,
        window.user_id,
        window.since,
        window.until,
        MAX_TRACES,
    )
    .fetch_all(&mut **transaction)
    .await?;

    Ok(rows
        .into_iter()
        .map(|row| Trace {
            source: Source::Agents,
            at: row.last_at,
            detail: if row.is_agent {
                "gave an agent this work".to_string()
            } else {
                "asked the assistant about this".to_string()
            },
            text: row.name,
        })
        .collect())
}

/// Pull requests the person wrote that changed.
async fn pull_requests(transaction: &mut Transaction<'_, Postgres>, window: &Window<'_>) -> Found {
    let rows = sqlx::query!(
        r#"
        SELECT
            request.owner || '/' || request.repo AS "repository!",
            request.title AS "title!",
            COALESCE(request.status, 'unknown') AS "status!",
            COALESCE(request.github_updated_at, request.updated_at) AS "changed_at!"
        FROM github_links link
        JOIN github_pull_request request ON request.author_github_user_id = link.github_user_id
        WHERE link.rox_id = $1
            AND request.title IS NOT NULL
            AND COALESCE(request.github_updated_at, request.updated_at) >= $2
            AND COALESCE(request.github_updated_at, request.updated_at) < $3
        ORDER BY 4 DESC
        LIMIT $4
        "#,
        window.user_id,
        window.since,
        window.until,
        MAX_TRACES,
    )
    .fetch_all(&mut **transaction)
    .await?;

    Ok(rows
        .into_iter()
        .map(|row| Trace {
            source: Source::Github,
            at: row.changed_at,
            detail: format!("wrote a pull request; now {}", row.status),
            text: format!("{}: {}", row.repository, row.title),
        })
        .collect())
}

/// The person's own messages in the channels they wrote to last. What bots
/// sent for them and what was imported is not their word.
async fn messages(transaction: &mut Transaction<'_, Postgres>, window: &Window<'_>) -> Found {
    let rows = sqlx::query!(
        r#"
        WITH channels AS MATERIALIZED (
            SELECT entity_id, max(occurred_at) AS last_at
            FROM activity_events
            WHERE actor_id = $1
                AND actor_id LIKE 'macro|%'
                AND agent_correlation_id IS NULL
                AND action <> ALL (ARRAY['opened', 'appearance_changed'])
                AND occurred_at >= $2
                AND occurred_at < $3
                AND entity_type = 'channel'
                AND action = 'messaged'
            GROUP BY entity_id
            ORDER BY last_at DESC
            LIMIT $5
        )
        SELECT
            message.content AS "content!",
            message.created_at AS "created_at!",
            channel.name AS "channel?"
        FROM channels
        CROSS JOIN LATERAL (
            SELECT
                sender_id, left(content, 600) AS content, created_at,
                imported_author, triggered_by_user_id
            FROM comms_messages
            WHERE parent_entity_type = 'channel'
                AND parent_entity_id = channels.entity_id
                AND created_at >= $2
                AND created_at < $3
                AND deleted_at IS NULL
            ORDER BY created_at DESC
            LIMIT $6
        ) message
        LEFT JOIN comms_channels channel ON channel.id = channels.entity_id::UUID
        WHERE message.sender_id = $1
            AND message.imported_author IS NULL
            AND message.triggered_by_user_id IS NULL
        ORDER BY message.created_at DESC
        LIMIT $4
        "#,
        window.user_id,
        window.since,
        window.until,
        MAX_TRACES,
        MAX_CHANNELS,
        MAX_CHANNEL_MESSAGES,
    )
    .fetch_all(&mut **transaction)
    .await?;

    Ok(rows
        .into_iter()
        .map(|row| Trace {
            source: Source::Chats,
            at: row.created_at,
            detail: match row.channel {
                Some(channel) => format!("wrote in the channel {channel}"),
                None => "wrote in a direct message".to_string(),
            },
            text: row.content,
        })
        .collect())
}

impl Traces for PgTraces {
    type Err = sqlx::Error;

    #[tracing::instrument(err, skip_all, fields(%source))]
    async fn traces(
        &self,
        claim: &Claim,
        source: Source,
        since: DateTime<Utc>,
        until: DateTime<Utc>,
    ) -> Result<Vec<Trace>, Self::Err> {
        let window = Window {
            user_id: claim.user_id.as_ref(),
            time_zone: &claim.time_zone,
            since,
            until,
        };
        let mut transaction = self.pool.begin().await?;
        sqlx::query!("SET LOCAL statement_timeout = '10s'")
            .execute(&mut *transaction)
            .await?;
        let found = match source {
            Source::Tasks => {
                let mut found = days(&mut transaction, &window).await?;
                found.extend(documents(&mut transaction, &window, Documents::Tasks).await?);
                found.extend(logged_time(&mut transaction, &window).await?);
                found
            }
            Source::Documents => documents(&mut transaction, &window, Documents::Others).await?,
            Source::Calendar => meetings(&mut transaction, &window).await?,
            Source::Agents => agents(&mut transaction, &window).await?,
            Source::Github => pull_requests(&mut transaction, &window).await?,
            Source::Chats => messages(&mut transaction, &window).await?,
            Source::Mail | Source::Person => Vec::new(),
        };
        transaction.commit().await?;

        Ok(found)
    }
}
