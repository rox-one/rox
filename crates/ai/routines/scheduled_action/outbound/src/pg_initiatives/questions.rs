//! What bots asked their owners about themselves, in `bot_initiative_question`.

use anyhow::{Context, Result};
use bot_id::BotId;
use chrono::{DateTime, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use rox_uuid::Uuid;
use scheduled_action_core::initiative::questions::{
    Asked, AskedQuestion, NewQuestion, QuestionState, QuestionStore, week_start,
};
use sqlx::PgExecutor;

use super::PgInitiatives;

#[cfg(test)]
mod test;

/// A question as stored.
struct QuestionRow {
    id: Uuid,
    message_id: Uuid,
    topic: String,
    question: String,
    options: Vec<String>,
    state: String,
}

impl QuestionRow {
    fn read(self) -> Result<AskedQuestion> {
        Ok(AskedQuestion {
            id: self.id,
            message_id: self.message_id,
            topic: self.topic,
            text: self.question,
            options: self.options,
            state: self.state.parse().context("a question's state")?,
        })
    }
}

/// What `owner` was asked. Reads at most one row for each topic of a profile.
async fn asked(
    executor: impl PgExecutor<'_>,
    owner: &RoxUserIdStr<'static>,
    today: DateTime<Utc>,
) -> Result<Asked> {
    let asked = sqlx::query_as!(
        Asked,
        r#"
        SELECT COALESCE(ARRAY_AGG(topic), '{}') AS "topics!",
               COUNT(*) FILTER (WHERE asked_at >= $2) AS "today!",
               COUNT(*) FILTER (WHERE asked_at >= $3) AS "this_week!",
               COALESCE(BOOL_OR(state = 'open' AND asked_at >= $3), FALSE) AS "waiting!"
        FROM bot_initiative_question
        WHERE user_id = $1
        "#,
        owner.as_ref(),
        today,
        week_start(today),
    )
    .fetch_one(executor)
    .await?;
    Ok(asked)
}

#[async_trait::async_trait]
impl QuestionStore for PgInitiatives {
    async fn asked(&self, owner: &RoxUserIdStr<'static>, today: DateTime<Utc>) -> Result<Asked> {
        asked(&self.pool, owner, today).await
    }

    async fn take(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
        new: &NewQuestion,
        today: DateTime<Utc>,
    ) -> Result<bool> {
        let mut transaction = self.pool.begin().await?;
        // The lock makes the count hold until the insert, whichever of the
        // owner's bots asks and wherever.
        let key = format!("bot_question:{}", owner.as_ref());
        sqlx::query!("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", key)
            .execute(&mut *transaction)
            .await?;
        let asked = asked(&mut *transaction, owner, today).await?;
        if !asked.welcomes_another() || asked.topics.contains(&new.question.topic) {
            return Ok(false);
        }
        let inserted = sqlx::query!(
            r#"
            INSERT INTO bot_initiative_question (
                id, user_id, bot_id, message_id, topic, question, options, asked_at
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            "#,
            new.id,
            owner.as_ref(),
            bot.as_uuid(),
            new.message_id,
            new.question.topic,
            new.question.text,
            &new.question.options,
            new.at,
        )
        .execute(&mut *transaction)
        .await;
        match inserted {
            // The profile was switched off meanwhile.
            Err(sqlx::Error::Database(error)) if error.is_foreign_key_violation() => {
                return Ok(false);
            }
            inserted => inserted?,
        };
        transaction.commit().await?;
        Ok(true)
    }

    async fn give_back(&self, question: Uuid) -> Result<()> {
        sqlx::query!(
            "DELETE FROM bot_initiative_question WHERE id = $1",
            question
        )
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn recent(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
    ) -> Result<Option<Vec<AskedQuestion>>> {
        if !self.is_theirs(owner, bot).await? {
            return Ok(None);
        }
        // One for each topic of a profile at most.
        let rows = sqlx::query_as!(
            QuestionRow,
            r#"
            SELECT id, message_id, topic, question, options, state
            FROM bot_initiative_question
            WHERE user_id = $1 AND bot_id = $2
            ORDER BY asked_at DESC
            "#,
            owner.as_ref(),
            bot.as_uuid(),
        )
        .fetch_all(&self.pool)
        .await?;
        let questions: Result<Vec<_>> = rows.into_iter().map(QuestionRow::read).collect();
        questions.map(Some)
    }

    async fn find(
        &self,
        owner: &RoxUserIdStr<'static>,
        question: Uuid,
    ) -> Result<Option<AskedQuestion>> {
        let row = sqlx::query_as!(
            QuestionRow,
            r#"
            SELECT asked.id, asked.message_id, asked.topic, asked.question, asked.options,
                   asked.state
            FROM bot_initiative_question AS asked
            JOIN bots AS bot ON bot.id = asked.bot_id
            WHERE asked.id = $1 AND asked.user_id = $2 AND bot.owner_user_id = $2
              AND bot.personal AND bot.deleted_at IS NULL
            "#,
            question,
            owner.as_ref(),
        )
        .fetch_optional(&self.pool)
        .await?;
        row.map(QuestionRow::read).transpose()
    }

    async fn settle(&self, question: Uuid, state: QuestionState) -> Result<bool> {
        let settled = sqlx::query!(
            "UPDATE bot_initiative_question SET state = $2 WHERE id = $1 AND state = 'open'",
            question,
            state.as_ref(),
        )
        .execute(&self.pool)
        .await?;
        Ok(settled.rows_affected() > 0)
    }
}
