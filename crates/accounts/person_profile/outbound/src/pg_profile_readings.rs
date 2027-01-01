//! PostgreSQL implementation of the [`ProfileReadings`] port: whose profile is
//! read next, and what a read leaves behind.

#[cfg(test)]
mod test;

use std::collections::HashSet;

use chrono::{DateTime, Duration, Utc};
use rox_user_id::cowlike::CowLike;
use rox_user_id::user_id::RoxUserIdStr;
use sqlx::{PgPool, Postgres, Transaction};
use uuid::Uuid;

use person_profile_core::models::{Change, Evidence, MAX_FACTS, Source};
use person_profile_core::ports::PersonProfileRepo;
use person_profile_core::reading::models::{
    Claim, FactUpdate, Finished, NewFact, NewPrediction, Reading, SourceCursor, Verdict,
};
use person_profile_core::reading::ports::{Known, ProfileReadings};

use crate::pg_person_profile_repo::{MAX_HISTORY, PgPersonProfileRepo};

/// The most evidence one fact keeps.
const MAX_EVIDENCE: i64 = 12;
/// How long an overdue prediction waits for a read that judges it.
const MAX_OVERDUE: Duration = Duration::days(14);
/// How long predictions are kept.
const KEEP_PREDICTIONS: Duration = Duration::days(180);

/// PostgreSQL-backed storage of profile reads.
#[derive(Debug, Clone)]
pub struct PgProfileReadings {
    pool: PgPool,
}

impl PgProfileReadings {
    /// Create the storage backed by the given connection pool.
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

fn percent(value: u8) -> i16 {
    i16::from(value)
}

/// Add the new facts the profile does not hold yet, in topics that are still
/// open, and say which.
async fn insert_facts(
    transaction: &mut Transaction<'_, Postgres>,
    user_id: &str,
    facts: &[NewFact],
    read_through: DateTime<Utc>,
) -> Result<Vec<Uuid>, sqlx::Error> {
    if facts.is_empty() {
        return Ok(Vec::new());
    }
    let ids: Vec<Uuid> = facts.iter().map(|fact| fact.id).collect();
    let topics: Vec<String> = facts.iter().map(|fact| fact.topic.to_string()).collect();
    let texts: Vec<String> = facts.iter().map(|fact| fact.text.clone()).collect();
    let confidence: Vec<i16> = facts.iter().map(|fact| percent(fact.confidence)).collect();

    sqlx::query_scalar!(
        r#"
        INSERT INTO person_profile_fact
            (id, user_id, topic, text, status, confidence, noticed_at, supported_at)
        SELECT learned.id, $1, learned.topic, learned.text, 'guess', learned.confidence, $6, $6
        FROM unnest($2::UUID[], $3::TEXT[], $4::TEXT[], $5::SMALLINT[])
            AS learned (id, topic, text, confidence)
        WHERE NOT EXISTS (
                SELECT 1 FROM person_profile_closed_topic closed
                WHERE closed.user_id = $1 AND closed.topic = learned.topic
            )
            AND NOT EXISTS (
                SELECT 1 FROM person_profile_fact fact
                WHERE fact.user_id = $1 AND lower(fact.text) = lower(learned.text)
            )
        RETURNING id
        "#,
        user_id,
        &ids,
        &topics,
        &texts,
        &confidence,
        read_through,
    )
    .fetch_all(&mut **transaction)
    .await
}

/// Change the facts the read found something about, and say which. What the
/// person agreed with, rewrote or had forgotten since the read began is left
/// as they left it.
async fn update_facts(
    transaction: &mut Transaction<'_, Postgres>,
    user_id: &str,
    updates: &[FactUpdate],
    read_through: DateTime<Utc>,
) -> Result<Vec<Uuid>, sqlx::Error> {
    if updates.is_empty() {
        return Ok(Vec::new());
    }
    let ids: Vec<Uuid> = updates.iter().map(|update| update.fact_id).collect();
    let texts: Vec<Option<String>> = updates.iter().map(|update| update.text.clone()).collect();
    let confidence: Vec<i16> = updates
        .iter()
        .map(|update| percent(update.confidence))
        .collect();
    // Only support makes a fact fresh again.
    let supported: Vec<Option<DateTime<Utc>>> = updates
        .iter()
        .map(|update| {
            let seen = update.evidence.iter().map(|entry| entry.observed_at).max();
            seen.filter(|_| update.change != Change::Weakened)
        })
        .collect();

    sqlx::query_scalar!(
        r#"
        UPDATE person_profile_fact fact
        SET text = CASE
                WHEN fact.status = 'guess' THEN COALESCE(learned.text, fact.text)
                ELSE fact.text
            END,
            confidence = CASE
                WHEN fact.status = 'guess' THEN learned.confidence
                ELSE fact.confidence
            END,
            supported_at = GREATEST(fact.supported_at, learned.supported_at)
        FROM unnest($2::UUID[], $3::TEXT[], $4::SMALLINT[], $5::TIMESTAMPTZ[])
            AS learned (id, text, confidence, supported_at)
        WHERE fact.id = learned.id
            AND fact.user_id = $1
            AND fact.supported_at <= $6
            AND (
                fact.status = 'guess'
                OR (fact.status = 'confirmed' AND learned.supported_at IS NOT NULL)
            )
        RETURNING fact.id
        "#,
        user_id,
        &ids,
        &texts as &[Option<String>],
        &confidence,
        &supported as &[Option<DateTime<Utc>>],
        read_through,
    )
    .fetch_all(&mut **transaction)
    .await
}

/// Store what the changed facts rest on and how they changed, and keep only
/// the newest of both.
async fn add_evidence(
    transaction: &mut Transaction<'_, Postgres>,
    changed: &[(Uuid, Change, &[Evidence])],
    read_through: DateTime<Utc>,
) -> Result<(), sqlx::Error> {
    if changed.is_empty() {
        return Ok(());
    }
    let fact_ids: Vec<Uuid> = changed.iter().map(|(id, _, _)| *id).collect();
    let changes: Vec<String> = changed
        .iter()
        .map(|(_, change, _)| change.as_ref().to_string())
        .collect();
    let history_ids: Vec<Uuid> = changed.iter().map(|_| Uuid::now_v7()).collect();
    let evidence: Vec<(Uuid, &Evidence)> = changed
        .iter()
        .flat_map(|(id, _, evidence)| evidence.iter().map(|entry| (*id, entry)))
        .collect();
    let evidence_ids: Vec<Uuid> = evidence.iter().map(|_| Uuid::now_v7()).collect();
    let rests: Vec<Uuid> = evidence.iter().map(|(id, _)| *id).collect();
    let sources: Vec<String> = evidence
        .iter()
        .map(|(_, entry)| entry.source.to_string())
        .collect();
    let texts: Vec<String> = evidence
        .iter()
        .map(|(_, entry)| entry.text.clone())
        .collect();
    let observed: Vec<DateTime<Utc>> = evidence
        .iter()
        .map(|(_, entry)| entry.observed_at)
        .collect();

    sqlx::query!(
        r#"
        INSERT INTO person_profile_evidence (id, fact_id, source, text, observed_at)
        SELECT * FROM unnest($1::UUID[], $2::UUID[], $3::TEXT[], $4::TEXT[], $5::TIMESTAMPTZ[])
        "#,
        &evidence_ids,
        &rests,
        &sources,
        &texts,
        &observed,
    )
    .execute(&mut **transaction)
    .await?;
    sqlx::query!(
        r#"
        UPDATE person_profile_fact fact
        SET sources = ARRAY(
            SELECT unnest(fact.sources)
            UNION
            SELECT learned.source
            FROM unnest($2::UUID[], $3::TEXT[]) AS learned (fact_id, source)
            WHERE learned.fact_id = fact.id
        )
        WHERE fact.id = ANY($1)
        "#,
        &fact_ids,
        &rests,
        &sources,
    )
    .execute(&mut **transaction)
    .await?;
    sqlx::query!(
        r#"
        INSERT INTO person_profile_history (id, fact_id, change, confidence, changed_at)
        SELECT learned.id, fact.id, learned.change, fact.confidence, $4
        FROM unnest($1::UUID[], $2::UUID[], $3::TEXT[]) AS learned (id, fact_id, change)
        JOIN person_profile_fact fact ON fact.id = learned.fact_id
        "#,
        &history_ids,
        &fact_ids,
        &changes,
        read_through,
    )
    .execute(&mut **transaction)
    .await?;
    sqlx::query!(
        r#"
        DELETE FROM person_profile_evidence
        WHERE id IN (
            SELECT old.id
            FROM unnest($1::UUID[]) AS changed (fact_id)
            CROSS JOIN LATERAL (
                SELECT id FROM person_profile_evidence
                WHERE person_profile_evidence.fact_id = changed.fact_id
                ORDER BY observed_at DESC, id DESC
                OFFSET $2
            ) old
        )
        "#,
        &fact_ids,
        MAX_EVIDENCE,
    )
    .execute(&mut **transaction)
    .await?;
    sqlx::query!(
        r#"
        DELETE FROM person_profile_history
        WHERE id IN (
            SELECT old.id
            FROM unnest($1::UUID[]) AS changed (fact_id)
            CROSS JOIN LATERAL (
                SELECT id FROM person_profile_history
                WHERE person_profile_history.fact_id = changed.fact_id
                ORDER BY changed_at DESC, id DESC
                OFFSET $2
            ) old
        )
        "#,
        &fact_ids,
        MAX_HISTORY,
    )
    .execute(&mut **transaction)
    .await?;

    Ok(())
}

/// Judge the predictions that are due, and clear away the old ones.
async fn judge(
    transaction: &mut Transaction<'_, Postgres>,
    user_id: &str,
    verdicts: &[Verdict],
    read_through: DateTime<Utc>,
) -> Result<(), sqlx::Error> {
    let shown_by = |verdict: &Verdict| verdict.shown_by.clone();
    let ids: Vec<Uuid> = verdicts
        .iter()
        .map(|verdict| verdict.prediction_id)
        .collect();
    let outcomes: Vec<String> = verdicts
        .iter()
        .map(|verdict| verdict.outcome.as_ref().to_string())
        .collect();
    let texts: Vec<Option<String>> = verdicts
        .iter()
        .map(|verdict| shown_by(verdict).map(|shown| shown.text))
        .collect();
    let sources: Vec<Option<String>> = verdicts
        .iter()
        .map(|verdict| shown_by(verdict).map(|shown| shown.source.to_string()))
        .collect();

    if !verdicts.is_empty() {
        sqlx::query!(
            r#"
            UPDATE person_profile_prediction prediction
            SET outcome = judged.outcome,
                outcome_text = judged.text,
                outcome_source = judged.source,
                checked_at = $6
            FROM unnest($2::UUID[], $3::TEXT[], $4::TEXT[], $5::TEXT[])
                AS judged (id, outcome, text, source)
            WHERE prediction.id = judged.id
                AND prediction.user_id = $1
                AND prediction.outcome = 'open'
            "#,
            user_id,
            &ids,
            &outcomes,
            &texts as &[Option<String>],
            &sources as &[Option<String>],
            read_through,
        )
        .execute(&mut **transaction)
        .await?;
    }
    sqlx::query!(
        r#"
        UPDATE person_profile_prediction
        SET outcome = 'unclear', checked_at = $3
        WHERE user_id = $1 AND outcome = 'open' AND due_at < $2
        "#,
        user_id,
        read_through - MAX_OVERDUE,
        read_through,
    )
    .execute(&mut **transaction)
    .await?;
    sqlx::query!(
        "DELETE FROM person_profile_prediction WHERE user_id = $1 AND made_at < $2",
        user_id,
        read_through - KEEP_PREDICTIONS,
    )
    .execute(&mut **transaction)
    .await?;

    Ok(())
}

/// Add predictions whose fact the profile holds.
async fn predict(
    transaction: &mut Transaction<'_, Postgres>,
    user_id: &str,
    predictions: &[NewPrediction],
    read_through: DateTime<Utc>,
) -> Result<(), sqlx::Error> {
    if predictions.is_empty() {
        return Ok(());
    }
    let ids: Vec<Uuid> = predictions.iter().map(|entry| entry.id).collect();
    let fact_ids: Vec<Uuid> = predictions.iter().map(|entry| entry.fact_id).collect();
    let texts: Vec<String> = predictions.iter().map(|entry| entry.text.clone()).collect();
    let due: Vec<DateTime<Utc>> = predictions.iter().map(|entry| entry.due_at).collect();
    sqlx::query!(
        r#"
        INSERT INTO person_profile_prediction (id, user_id, fact_id, text, made_at, due_at)
        SELECT expected.id, $1, fact.id, expected.text, $6, expected.due_at
        FROM unnest($2::UUID[], $3::UUID[], $4::TEXT[], $5::TIMESTAMPTZ[])
            AS expected (id, fact_id, text, due_at)
        JOIN person_profile_fact fact ON fact.id = expected.fact_id
        WHERE fact.user_id = $1 AND fact.status <> 'forgotten'
        "#,
        user_id,
        &ids,
        &fact_ids,
        &texts,
        &due,
        read_through,
    )
    .execute(&mut **transaction)
    .await?;

    Ok(())
}

impl ProfileReadings for PgProfileReadings {
    type Err = sqlx::Error;

    #[tracing::instrument(err, skip_all)]
    async fn claim(
        &self,
        now: DateTime<Utc>,
        lease_until: DateTime<Utc>,
    ) -> Result<Option<Claim>, Self::Err> {
        let row = sqlx::query!(
            r#"
            UPDATE person_profile
            SET read_lease_until = $2
            WHERE user_id = (
                SELECT user_id FROM person_profile
                WHERE next_read_at <= $1
                    AND (read_lease_until IS NULL OR read_lease_until < $1)
                ORDER BY next_read_at
                LIMIT 1
                FOR UPDATE SKIP LOCKED
            )
            RETURNING
                user_id, next_read_at, time_zone, language, failed_reads,
                read_lease_until AS "lease_until!"
            "#,
            now,
            lease_until,
        )
        .fetch_optional(&self.pool)
        .await?;
        let Some(row) = row else {
            return Ok(None);
        };
        let sources = sqlx::query!(
            r#"
            SELECT source, read_through FROM person_profile_source
            WHERE user_id = $1
            ORDER BY source
            "#,
            row.user_id,
        )
        .fetch_all(&self.pool)
        .await?;

        Ok(Some(Claim {
            user_id: RoxUserIdStr::parse_from_str(&row.user_id)
                .map_err(|error| sqlx::Error::Decode(Box::new(error)))?
                .into_owned(),
            lease_until: row.lease_until,
            due_at: row.next_read_at,
            sources: sources
                .into_iter()
                .filter_map(|row| {
                    Some(SourceCursor {
                        source: row.source.parse().ok()?,
                        read_through: row.read_through,
                    })
                })
                .collect(),
            time_zone: row.time_zone,
            language: row.language,
            failed_reads: u8::try_from(row.failed_reads).unwrap_or(u8::MAX),
        }))
    }

    #[tracing::instrument(err, skip_all)]
    async fn known(
        &self,
        user_id: &RoxUserIdStr<'_>,
        since: DateTime<Utc>,
    ) -> Result<Known, Self::Err> {
        let profiles = PgPersonProfileRepo::new(self.pool.clone());

        Ok(Known {
            facts: profiles.facts(user_id).await?,
            predictions: profiles.predictions(user_id, since).await?,
        })
    }

    #[tracing::instrument(err, skip_all, fields(facts = reading.facts.len()))]
    async fn store(
        &self,
        claim: &Claim,
        finished: &Finished,
        reading: Reading,
    ) -> Result<bool, Self::Err> {
        let user_id = claim.user_id.as_ref();
        let read_through = finished.read_through;
        let mut transaction = self.pool.begin().await?;
        // The lock keeps the sources and the number of facts as they are read
        // here until everything is stored.
        let held = sqlx::query_scalar!(
            r#"
            SELECT user_id FROM person_profile
            WHERE user_id = $1 AND read_lease_until = $2
            FOR UPDATE
            "#,
            user_id,
            claim.lease_until,
        )
        .fetch_optional(&mut *transaction)
        .await?;
        if held.is_none() {
            return Ok(false);
        }
        let now = sqlx::query!(
            r#"
            SELECT
                ARRAY(SELECT source FROM person_profile_source WHERE user_id = $1) AS "sources!",
                (SELECT count(*) FROM person_profile_fact WHERE user_id = $1) AS "facts!"
            "#,
            user_id,
        )
        .fetch_one(&mut *transaction)
        .await?;
        let allowed: Vec<Source> = now
            .sources
            .iter()
            .filter_map(|name| name.parse().ok())
            .collect();
        let held_facts = usize::try_from(now.facts).unwrap_or(MAX_FACTS);
        let reading = reading.only(&allowed, MAX_FACTS.saturating_sub(held_facts));

        let mut stored: HashSet<Uuid> =
            insert_facts(&mut transaction, user_id, &reading.facts, read_through)
                .await?
                .into_iter()
                .collect();
        stored
            .extend(update_facts(&mut transaction, user_id, &reading.updates, read_through).await?);
        let noticed = reading
            .facts
            .iter()
            .map(|fact| (fact.id, Change::Noticed, fact.evidence.as_slice()));
        let updated = reading
            .updates
            .iter()
            .map(|update| (update.fact_id, update.change, update.evidence.as_slice()));
        let changed: Vec<_> = noticed
            .chain(updated)
            .filter(|(id, _, _)| stored.contains(id))
            .collect();
        add_evidence(&mut transaction, &changed, read_through).await?;
        judge(&mut transaction, user_id, &reading.verdicts, read_through).await?;
        predict(
            &mut transaction,
            user_id,
            &reading.predictions,
            read_through,
        )
        .await?;

        let answered: Vec<String> = finished.sources.iter().map(ToString::to_string).collect();
        sqlx::query!(
            r#"
            UPDATE person_profile_source SET read_through = $3
            WHERE user_id = $1 AND source = ANY($2)
            "#,
            user_id,
            &answered,
            read_through,
        )
        .execute(&mut *transaction)
        .await?;
        // A source added during the read has made the next one due at once.
        sqlx::query!(
            r#"
            UPDATE person_profile
            SET last_read_at = $2,
                next_read_at = CASE WHEN next_read_at = $3 THEN $4 ELSE next_read_at END,
                read_lease_until = NULL,
                failed_reads = 0
            WHERE user_id = $1
            "#,
            user_id,
            read_through,
            claim.due_at,
            finished.next_read_at,
        )
        .execute(&mut *transaction)
        .await?;
        transaction.commit().await?;

        Ok(true)
    }

    #[tracing::instrument(err, skip_all)]
    async fn postpone(&self, claim: &Claim, next: DateTime<Utc>) -> Result<(), Self::Err> {
        sqlx::query!(
            r#"
            UPDATE person_profile
            SET next_read_at = CASE WHEN next_read_at = $3 THEN $4 ELSE next_read_at END,
                read_lease_until = NULL,
                failed_reads = LEAST(failed_reads + 1, 100)
            WHERE user_id = $1 AND read_lease_until = $2
            "#,
            claim.user_id.as_ref(),
            claim.lease_until,
            claim.due_at,
            next,
        )
        .execute(&self.pool)
        .await?;

        Ok(())
    }
}
