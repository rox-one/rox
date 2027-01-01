//! PostgreSQL implementation of the [`PersonProfileRepo`] port, on
//! `person_profile` and the tables below it.

mod rows;
#[cfg(test)]
mod test;

use chrono::{DateTime, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

use person_profile_core::models::{
    Change, Explanation, FactDetail, Facts, MAX_FACTS, Prediction, Settings, Start, Topic,
};
use person_profile_core::ports::{PersonProfileRepo, TellOutcome, Told};

use rows::{EvidenceRow, FactRow, HistoryRow, PredictionRow, sources};

/// The most history entries one fact keeps.
pub(crate) const MAX_HISTORY: i64 = 40;
/// The most predictions one read returns.
const MAX_PREDICTIONS: i64 = 1000;
/// The most pieces of evidence and predictions shown with one fact.
const MAX_DETAILS: i64 = 50;
/// How sure the app stays of a fact the person says no longer holds.
const DOUBTED: i16 = 20;

/// PostgreSQL-backed living profile repository.
#[derive(Debug, Clone)]
pub struct PgPersonProfileRepo {
    pool: PgPool,
}

impl PgPersonProfileRepo {
    /// Create a repository backed by the given connection pool.
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

/// Add a change to a fact's history and drop what is older than the newest
/// [`MAX_HISTORY`].
async fn add_history(
    transaction: &mut Transaction<'_, Postgres>,
    fact_id: Uuid,
    change: Change,
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        r#"
        INSERT INTO person_profile_history (id, fact_id, change, confidence)
        SELECT $1, id, $3, confidence FROM person_profile_fact WHERE id = $2
        "#,
        Uuid::now_v7(),
        fact_id,
        change.as_ref(),
    )
    .execute(&mut **transaction)
    .await?;
    sqlx::query!(
        r#"
        DELETE FROM person_profile_history
        WHERE id IN (
            SELECT id FROM person_profile_history
            WHERE fact_id = $1
            ORDER BY changed_at DESC, id DESC
            OFFSET $2
        )
        "#,
        fact_id,
        MAX_HISTORY,
    )
    .execute(&mut **transaction)
    .await?;

    Ok(())
}

/// Delete what was learned only from sources outside `allowed`.
async fn unlearn(
    transaction: &mut Transaction<'_, Postgres>,
    user_id: &RoxUserIdStr<'_>,
    allowed: &[String],
) -> Result<(), sqlx::Error> {
    sqlx::query!(
        r#"
        DELETE FROM person_profile_evidence evidence
        USING person_profile_fact fact
        WHERE fact.user_id = $1
            AND evidence.fact_id = fact.id
            AND evidence.source <> 'person'
            AND evidence.source <> ALL($2)
        "#,
        user_id.as_ref(),
        allowed,
    )
    .execute(&mut **transaction)
    .await?;
    sqlx::query!(
        r#"
        UPDATE person_profile_prediction
        SET outcome_text = NULL, outcome_source = NULL
        WHERE user_id = $1 AND outcome_source <> ALL($2)
        "#,
        user_id.as_ref(),
        allowed,
    )
    .execute(&mut **transaction)
    .await?;
    sqlx::query!(
        r#"
        DELETE FROM person_profile_fact
        WHERE user_id = $1 AND status = 'guess' AND NOT sources && ($2 || ARRAY['person'])
        "#,
        user_id.as_ref(),
        allowed,
    )
    .execute(&mut **transaction)
    .await?;
    sqlx::query!(
        r#"
        UPDATE person_profile_fact
        SET sources = ARRAY(
            SELECT source FROM unnest(sources) source
            WHERE source = 'person' OR source = ANY($2)
        )
        WHERE user_id = $1 AND NOT sources <@ ($2 || ARRAY['person'])
        "#,
        user_id.as_ref(),
        allowed,
    )
    .execute(&mut **transaction)
    .await?;

    Ok(())
}

impl PersonProfileRepo for PgPersonProfileRepo {
    type Err = sqlx::Error;

    #[tracing::instrument(err, skip_all)]
    async fn settings(&self, user_id: &RoxUserIdStr<'_>) -> Result<Option<Settings>, Self::Err> {
        let row = sqlx::query!(
            r#"
            SELECT
                started_at,
                last_read_at,
                ARRAY(
                    SELECT source FROM person_profile_source
                    WHERE person_profile_source.user_id = person_profile.user_id
                ) AS "sources!"
            FROM person_profile
            WHERE user_id = $1
            "#,
            user_id.as_ref(),
        )
        .fetch_optional(&self.pool)
        .await?;

        Ok(row.map(|row| Settings {
            sources: sources(&row.sources),
            started_at: row.started_at,
            last_read_at: row.last_read_at,
        }))
    }

    #[tracing::instrument(err, skip_all, fields(sources = start.sources.len()))]
    async fn start(&self, user_id: &RoxUserIdStr<'_>, start: &Start) -> Result<(), Self::Err> {
        let allowed: Vec<String> = start.sources.iter().map(ToString::to_string).collect();
        let mut transaction = self.pool.begin().await?;

        // The row lock keeps a running read from storing what it learned from
        // a source that is switched off here.
        sqlx::query!(
            r#"
            INSERT INTO person_profile (user_id, time_zone, language)
            VALUES ($1, $2, $3)
            ON CONFLICT (user_id) DO UPDATE SET
                time_zone = EXCLUDED.time_zone,
                language = EXCLUDED.language
            "#,
            user_id.as_ref(),
            start.time_zone,
            start.language,
        )
        .execute(&mut *transaction)
        .await?;
        let dropped = sqlx::query!(
            "DELETE FROM person_profile_source WHERE user_id = $1 AND source <> ALL($2)",
            user_id.as_ref(),
            &allowed,
        )
        .execute(&mut *transaction)
        .await?;
        if dropped.rows_affected() > 0 {
            unlearn(&mut transaction, user_id, &allowed).await?;
        }
        let added = sqlx::query!(
            r#"
            INSERT INTO person_profile_source (user_id, source)
            SELECT $1, source FROM unnest($2::TEXT[]) source
            ON CONFLICT (user_id, source) DO NOTHING
            "#,
            user_id.as_ref(),
            &allowed,
        )
        .execute(&mut *transaction)
        .await?;
        if added.rows_affected() > 0 {
            sqlx::query!(
                "UPDATE person_profile SET next_read_at = now() WHERE user_id = $1",
                user_id.as_ref(),
            )
            .execute(&mut *transaction)
            .await?;
        }

        transaction.commit().await
    }

    #[tracing::instrument(err, skip_all)]
    async fn stop(&self, user_id: &RoxUserIdStr<'_>) -> Result<(), Self::Err> {
        sqlx::query!(
            "DELETE FROM person_profile WHERE user_id = $1",
            user_id.as_ref(),
        )
        .execute(&self.pool)
        .await?;

        Ok(())
    }

    #[tracing::instrument(err, skip_all)]
    async fn facts(&self, user_id: &RoxUserIdStr<'_>) -> Result<Facts, Self::Err> {
        let rows = sqlx::query_as!(
            FactRow,
            r#"
            SELECT id, topic, text, status, confidence, sources, noticed_at, supported_at
            FROM person_profile_fact
            WHERE user_id = $1
            ORDER BY topic, confidence DESC, id
            "#,
            user_id.as_ref(),
        )
        .fetch_all(&self.pool)
        .await?;
        let closed = sqlx::query_scalar!(
            "SELECT topic FROM person_profile_closed_topic WHERE user_id = $1 ORDER BY topic",
            user_id.as_ref(),
        )
        .fetch_all(&self.pool)
        .await?;

        rows::facts(rows, &closed)
    }

    #[tracing::instrument(err, skip_all)]
    async fn predictions(
        &self,
        user_id: &RoxUserIdStr<'_>,
        since: DateTime<Utc>,
    ) -> Result<Vec<Prediction>, Self::Err> {
        let rows = sqlx::query_as!(
            PredictionRow,
            r#"
            SELECT
                prediction.id, prediction.fact_id, fact.topic, fact.sources, prediction.text,
                prediction.made_at, prediction.due_at, prediction.outcome,
                prediction.outcome_text, prediction.checked_at, prediction.explanation
            FROM person_profile_prediction prediction
            JOIN person_profile_fact fact ON fact.id = prediction.fact_id
            WHERE prediction.user_id = $1 AND prediction.made_at >= $2
            ORDER BY prediction.made_at DESC
            LIMIT $3
            "#,
            user_id.as_ref(),
            since,
            MAX_PREDICTIONS,
        )
        .fetch_all(&self.pool)
        .await?;

        rows::predictions(rows)
    }

    #[tracing::instrument(err, skip_all, fields(%fact_id))]
    async fn fact(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
    ) -> Result<Option<FactDetail>, Self::Err> {
        let row = sqlx::query_as!(
            FactRow,
            r#"
            SELECT id, topic, text, status, confidence, sources, noticed_at, supported_at
            FROM person_profile_fact
            WHERE id = $1 AND user_id = $2 AND status <> 'forgotten'
            "#,
            fact_id,
            user_id.as_ref(),
        )
        .fetch_optional(&self.pool)
        .await?;
        let Some(fact) = row.map(FactRow::known).transpose()?.flatten() else {
            return Ok(None);
        };
        let evidence = sqlx::query_as!(
            EvidenceRow,
            r#"
            SELECT source, text, observed_at
            FROM person_profile_evidence
            WHERE fact_id = $1
            ORDER BY observed_at DESC
            LIMIT $2
            "#,
            fact_id,
            MAX_DETAILS,
        )
        .fetch_all(&self.pool)
        .await?;
        let history = sqlx::query_as!(
            HistoryRow,
            r#"
            SELECT change, confidence, changed_at
            FROM person_profile_history
            WHERE fact_id = $1
            ORDER BY changed_at DESC, id DESC
            LIMIT $2
            "#,
            fact_id,
            MAX_HISTORY,
        )
        .fetch_all(&self.pool)
        .await?;
        let predictions = sqlx::query_as!(
            PredictionRow,
            r#"
            SELECT
                prediction.id, prediction.fact_id, fact.topic, fact.sources, prediction.text,
                prediction.made_at, prediction.due_at, prediction.outcome,
                prediction.outcome_text, prediction.checked_at, prediction.explanation
            FROM person_profile_prediction prediction
            JOIN person_profile_fact fact ON fact.id = prediction.fact_id
            WHERE prediction.fact_id = $1
            ORDER BY prediction.made_at DESC
            LIMIT $2
            "#,
            fact_id,
            MAX_DETAILS,
        )
        .fetch_all(&self.pool)
        .await?;

        Ok(Some(FactDetail {
            fact,
            evidence: rows::evidence(evidence),
            history: rows::history(history)?,
            predictions: rows::predictions(predictions)?,
        }))
    }

    #[tracing::instrument(err, skip_all, fields(%fact_id))]
    async fn confirm(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
        text: Option<&str>,
    ) -> Result<bool, Self::Err> {
        let mut transaction = self.pool.begin().await?;
        // A rewritten fact rests on the person's word alone.
        let updated = sqlx::query!(
            r#"
            UPDATE person_profile_fact
            SET status = 'confirmed',
                confidence = 100,
                text = COALESCE($3, text),
                sources = CASE
                    WHEN $3::TEXT IS NOT NULL THEN ARRAY['person']
                    ELSE array_remove(sources, 'person') || ARRAY['person']
                END,
                supported_at = now()
            WHERE id = $1 AND user_id = $2 AND status <> 'forgotten'
            "#,
            fact_id,
            user_id.as_ref(),
            text,
        )
        .execute(&mut *transaction)
        .await?;
        if updated.rows_affected() == 0 {
            return Ok(false);
        }
        if text.is_some() {
            sqlx::query!(
                "DELETE FROM person_profile_evidence WHERE fact_id = $1",
                fact_id
            )
            .execute(&mut *transaction)
            .await?;
            sqlx::query!(
                "DELETE FROM person_profile_prediction WHERE fact_id = $1 AND outcome = 'open'",
                fact_id,
            )
            .execute(&mut *transaction)
            .await?;
        }
        let change = match text {
            Some(_) => Change::Corrected,
            None => Change::Confirmed,
        };
        add_history(&mut transaction, fact_id, change).await?;
        transaction.commit().await?;

        Ok(true)
    }

    #[tracing::instrument(err, skip_all, fields(topic = %told.topic))]
    async fn tell(
        &self,
        user_id: &RoxUserIdStr<'_>,
        told: &Told,
    ) -> Result<TellOutcome, Self::Err> {
        let mut transaction = self.pool.begin().await?;
        // The lock makes the count hold until the insert.
        let on = sqlx::query_scalar!(
            "SELECT user_id FROM person_profile WHERE user_id = $1 FOR UPDATE",
            user_id.as_ref(),
        )
        .fetch_optional(&mut *transaction)
        .await?;
        if on.is_none() {
            return Ok(TellOutcome::Off);
        }
        let stored = sqlx::query!(
            r#"
            SELECT
                count(*) AS "facts!",
                COALESCE(bool_or(answer_key = $2), FALSE) AS "answered!"
            FROM person_profile_fact
            WHERE user_id = $1
            "#,
            user_id.as_ref(),
            told.key,
        )
        .fetch_one(&mut *transaction)
        .await?;
        if stored.answered {
            return Ok(TellOutcome::Stored);
        }
        if usize::try_from(stored.facts).is_ok_and(|facts| facts >= MAX_FACTS) {
            return Ok(TellOutcome::Full);
        }
        sqlx::query!(
            r#"
            INSERT INTO person_profile_fact
                (id, user_id, topic, text, status, confidence, sources, answer_key)
            VALUES ($1, $2, $3, $4, 'confirmed', 100, ARRAY['person'], $5)
            "#,
            told.id,
            user_id.as_ref(),
            told.topic.as_ref(),
            told.text,
            told.key,
        )
        .execute(&mut *transaction)
        .await?;
        add_history(&mut transaction, told.id, Change::Told).await?;
        transaction.commit().await?;

        Ok(TellOutcome::Stored)
    }

    #[tracing::instrument(err, skip_all, fields(%fact_id))]
    async fn forget(&self, user_id: &RoxUserIdStr<'_>, fact_id: Uuid) -> Result<bool, Self::Err> {
        let mut transaction = self.pool.begin().await?;
        let updated = sqlx::query!(
            r#"
            UPDATE person_profile_fact
            SET status = 'forgotten', confidence = 0, sources = '{}'
            WHERE id = $1 AND user_id = $2
            "#,
            fact_id,
            user_id.as_ref(),
        )
        .execute(&mut *transaction)
        .await?;
        if updated.rows_affected() == 0 {
            return Ok(false);
        }
        sqlx::query!(
            "DELETE FROM person_profile_evidence WHERE fact_id = $1",
            fact_id
        )
        .execute(&mut *transaction)
        .await?;
        sqlx::query!(
            "DELETE FROM person_profile_history WHERE fact_id = $1",
            fact_id
        )
        .execute(&mut *transaction)
        .await?;
        sqlx::query!(
            "DELETE FROM person_profile_prediction WHERE fact_id = $1",
            fact_id
        )
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;

        Ok(true)
    }

    #[tracing::instrument(err, skip_all, fields(%fact_id))]
    async fn erase_forgotten(
        &self,
        user_id: &RoxUserIdStr<'_>,
        fact_id: Uuid,
    ) -> Result<bool, Self::Err> {
        let deleted = sqlx::query!(
            r#"
            DELETE FROM person_profile_fact
            WHERE id = $1 AND user_id = $2 AND status = 'forgotten'
            "#,
            fact_id,
            user_id.as_ref(),
        )
        .execute(&self.pool)
        .await?;

        Ok(deleted.rows_affected() > 0)
    }

    #[tracing::instrument(err, skip_all, fields(%topic, closed))]
    async fn set_topic_closed(
        &self,
        user_id: &RoxUserIdStr<'_>,
        topic: Topic,
        closed: bool,
    ) -> Result<bool, Self::Err> {
        if !closed {
            sqlx::query!(
                "DELETE FROM person_profile_closed_topic WHERE user_id = $1 AND topic = $2",
                user_id.as_ref(),
                topic.as_ref(),
            )
            .execute(&self.pool)
            .await?;
            return Ok(true);
        }
        // An update that changes nothing still counts, so that closing twice
        // is told apart from a profile that is off.
        let stored = sqlx::query!(
            r#"
            INSERT INTO person_profile_closed_topic (user_id, topic)
            SELECT user_id, $2 FROM person_profile WHERE user_id = $1
            ON CONFLICT (user_id, topic) DO UPDATE SET topic = EXCLUDED.topic
            "#,
            user_id.as_ref(),
            topic.as_ref(),
        )
        .execute(&self.pool)
        .await?;

        Ok(stored.rows_affected() > 0)
    }

    #[tracing::instrument(err, skip_all, fields(%prediction_id))]
    async fn explain(
        &self,
        user_id: &RoxUserIdStr<'_>,
        prediction_id: Uuid,
        explanation: Explanation,
    ) -> Result<bool, Self::Err> {
        let mut transaction = self.pool.begin().await?;
        let fact_id = sqlx::query_scalar!(
            r#"
            UPDATE person_profile_prediction
            SET explanation = $3
            WHERE id = $1 AND user_id = $2 AND outcome = 'miss'
            RETURNING fact_id
            "#,
            prediction_id,
            user_id.as_ref(),
            explanation.as_ref(),
        )
        .fetch_optional(&mut *transaction)
        .await?;
        let Some(fact_id) = fact_id else {
            return Ok(false);
        };
        if explanation == Explanation::Changed {
            sqlx::query!(
                r#"
                UPDATE person_profile_fact
                SET status = 'guess', confidence = LEAST(confidence, $2)
                WHERE id = $1
                "#,
                fact_id,
                DOUBTED,
            )
            .execute(&mut *transaction)
            .await?;
            add_history(&mut transaction, fact_id, Change::Weakened).await?;
        }
        transaction.commit().await?;

        Ok(true)
    }
}
