//! What bots brought, in `bot_initiative_proposal`, what their owners don't
//! want, in `bot_initiative_refusal`, and the looks, in `bot_initiative_look`.

use anyhow::{Context, Result};
use bot_id::BotId;
use chrono::{DateTime, Utc};
use rox_user_id::user_id::RoxUserIdStr;
use rox_uuid::{Uuid, generate_uuid_v7};
use scheduled_action_core::initiative::answers::{
    AnswerStore, BroughtProposal, DeclineScope, KeptAnswer, LookRecord, Posted, ProposalState,
    Refusal,
};
use scheduled_action_core::initiative::pace::{Pace, UNANSWERED_IN_A_ROW};
use scheduled_action_core::initiative::proposals::Proposal;

use super::PgInitiatives;

#[cfg(test)]
mod test;

/// How many of its last messages a bot is reminded of.
const RECENT: i32 = 6;
/// How many of the last proposals are shown with their answers.
const SHOWN: i64 = 100;
/// The most brought again at once. The rest follows a little later.
const MOST_RETURNED: i64 = 9;
/// The most refusals read. Each took a press, so nobody gets near it.
const MOST_REFUSALS: i64 = 1_000;
/// How many looks are shown.
const SHOWN_LOOKS: i64 = 30;

/// A proposal as stored.
struct ProposalRow {
    id: Uuid,
    bot_id: Uuid,
    message_id: Uuid,
    kind: String,
    title: String,
    offer: Option<String>,
    state: String,
    postponed_until: Option<DateTime<Utc>>,
    declined: Option<String>,
}

impl ProposalRow {
    fn read(self) -> Result<(BotId, BroughtProposal)> {
        let declined = self.declined.as_deref().map(str::parse).transpose();
        let proposal = BroughtProposal {
            id: self.id,
            message_id: self.message_id,
            kind: self.kind.parse().context("a proposal's kind")?,
            title: self.title,
            offer: self.offer,
            state: self.state.parse().context("a proposal's state")?,
            postponed_until: self.postponed_until,
            declined: declined.context("what a proposal's owner declined")?,
        };
        Ok((BotId::new_from_uuid(self.bot_id), proposal))
    }
}

#[async_trait::async_trait]
impl AnswerStore for PgInitiatives {
    async fn brought(
        &self,
        bot: BotId,
        posted: &Posted,
        proposals: &[Proposal],
        at: DateTime<Utc>,
    ) -> Result<()> {
        let ids: Vec<Uuid> = proposals.iter().map(|_| generate_uuid_v7()).collect();
        let kinds: Vec<String> = proposals
            .iter()
            .map(|one| one.kind.as_ref().to_owned())
            .collect();
        let titles: Vec<String> = proposals.iter().map(|one| one.title.clone()).collect();
        let bodies: Vec<String> = proposals.iter().map(|one| one.text.clone()).collect();
        let offers: Vec<Option<String>> = proposals.iter().map(|one| one.offer.clone()).collect();
        sqlx::query!(
            r#"
            WITH old AS (
                DELETE FROM bot_initiative_proposal
                WHERE bot_id = $1 AND brought_at < $3::TIMESTAMPTZ - INTERVAL '90 days'
                  AND state <> 'postponed'
            ), brought AS (
                INSERT INTO bot_initiative_proposal (
                    id, bot_id, message_id, position, kind, title, body, offer, brought_at
                )
                SELECT one.id, $1, $5, one.position, one.kind, one.title, one.body, one.offer, $3
                FROM UNNEST($6::UUID[], $7::TEXT[], $8::TEXT[], $9::TEXT[], $10::TEXT[])
                    WITH ORDINALITY AS one (id, kind, title, body, offer, position)
            )
            UPDATE bot_background_initiative
            SET last_proposal = $2, last_proposed_at = $3,
                recent_proposals = (ARRAY[$2] || recent_proposals)[1:$4]
            WHERE bot_id = $1
            "#,
            bot.as_uuid(),
            posted.text,
            at,
            RECENT,
            posted.message_id,
            &ids,
            &kinds,
            &titles,
            &bodies,
            &offers as &[Option<String>],
        )
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn pace(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
        today: DateTime<Utc>,
    ) -> Result<Pace> {
        // What came in one message has one `brought_at`, which it keeps when
        // it is brought again.
        let pace = sqlx::query_as!(
            Pace,
            r#"
            SELECT (
                SELECT COUNT(DISTINCT (proposal.bot_id, proposal.brought_at))
                FROM bots AS bot
                JOIN bot_initiative_proposal AS proposal ON proposal.bot_id = bot.id
                WHERE bot.owner_user_id = $1 AND bot.deleted_at IS NULL
                  AND proposal.brought_at >= $3
            ) AS "today!", (
                SELECT COUNT(*)
                FROM (
                    SELECT BOOL_AND(state = 'open') AS untouched,
                           (ARRAY_AGG(message_id))[1] AS message_id
                    FROM bot_initiative_proposal
                    WHERE bot_id = $2
                    GROUP BY brought_at
                    ORDER BY brought_at DESC
                    LIMIT $4
                ) AS last
                WHERE last.untouched AND NOT EXISTS (
                    SELECT 1
                    FROM comms_messages AS shown
                    JOIN comms_messages AS said
                      ON said.parent_entity_type = shown.parent_entity_type
                     AND said.parent_entity_id = shown.parent_entity_id
                     AND said.created_at > shown.created_at
                    WHERE shown.id = last.message_id AND said.sender_id = $1
                )
            ) AS "unanswered!"
            "#,
            owner.as_ref(),
            bot.as_uuid(),
            today,
            UNANSWERED_IN_A_ROW,
        )
        .fetch_one(&self.pool)
        .await?;
        Ok(pace)
    }

    async fn recent(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
    ) -> Result<Option<Vec<BroughtProposal>>> {
        let rows = sqlx::query_as!(
            ProposalRow,
            r#"
            SELECT proposal.id, proposal.bot_id, proposal.message_id, proposal.kind,
                   proposal.title, proposal.offer, proposal.state, proposal.postponed_until,
                   proposal.declined
            FROM bot_initiative_proposal AS proposal
            JOIN bots AS bot ON bot.id = proposal.bot_id
            WHERE proposal.bot_id = $1 AND bot.owner_user_id = $2 AND bot.personal
              AND bot.deleted_at IS NULL
            ORDER BY proposal.brought_at DESC, proposal.position
            LIMIT $3
            "#,
            bot.as_uuid(),
            owner.as_ref(),
            SHOWN,
        )
        .fetch_all(&self.pool)
        .await?;
        if rows.is_empty() {
            let theirs = sqlx::query_scalar!(
                r#"
                SELECT EXISTS (
                    SELECT 1 FROM bots
                    WHERE id = $1 AND owner_user_id = $2 AND personal AND deleted_at IS NULL
                ) AS "theirs!"
                "#,
                bot.as_uuid(),
                owner.as_ref(),
            )
            .fetch_one(&self.pool)
            .await?;
            return Ok(theirs.then(Vec::new));
        }
        let proposals: Result<Vec<_>> = rows
            .into_iter()
            .map(|row| row.read().map(|(_, one)| one))
            .collect();
        proposals.map(Some)
    }

    async fn find(
        &self,
        owner: &RoxUserIdStr<'static>,
        proposal: Uuid,
    ) -> Result<Option<(BotId, BroughtProposal)>> {
        let row = sqlx::query_as!(
            ProposalRow,
            r#"
            SELECT proposal.id, proposal.bot_id, proposal.message_id, proposal.kind,
                   proposal.title, proposal.offer, proposal.state, proposal.postponed_until,
                   proposal.declined
            FROM bot_initiative_proposal AS proposal
            JOIN bots AS bot ON bot.id = proposal.bot_id
            WHERE proposal.id = $1 AND bot.owner_user_id = $2 AND bot.personal
              AND bot.deleted_at IS NULL
            "#,
            proposal,
            owner.as_ref(),
        )
        .fetch_optional(&self.pool)
        .await?;
        row.map(ProposalRow::read).transpose()
    }

    async fn answer(&self, proposal: Uuid, answer: KeptAnswer) -> Result<bool> {
        let (state, until, declined) = match answer {
            KeptAnswer::Accepted => (ProposalState::Accepted, None, None),
            KeptAnswer::Postponed(until) => (ProposalState::Postponed, Some(until), None),
            KeptAnswer::Declined(scope) => (ProposalState::Declined, None, Some(scope)),
            KeptAnswer::Reopened => (ProposalState::Open, None, None),
        };
        // A kind is refused in the bot's plan.
        let refused = declined.filter(|scope| *scope != DeclineScope::Kind);
        let answered = sqlx::query_scalar!(
            r#"
            WITH answered AS (
                UPDATE bot_initiative_proposal
                SET state = $2, postponed_until = $3, declined = $4
                WHERE id = $1 AND (state = 'open') = ($2 <> 'open')
                RETURNING id, bot_id, kind, title
            ), refused AS (
                INSERT INTO bot_initiative_refusal (id, bot_id, kind, title, similar_too)
                SELECT id, bot_id, kind, title, $5::BOOLEAN FROM answered
                WHERE $5::BOOLEAN IS NOT NULL
                ON CONFLICT (id) DO UPDATE SET similar_too = EXCLUDED.similar_too
            ), forgotten AS (
                DELETE FROM bot_initiative_refusal
                WHERE $2 = 'open' AND id IN (SELECT id FROM answered)
            )
            SELECT EXISTS (SELECT 1 FROM answered) AS "answered!"
            "#,
            proposal,
            state.as_ref(),
            until,
            declined.as_ref().map(AsRef::as_ref),
            refused.map(|scope| scope == DeclineScope::Similar),
        )
        .fetch_one(&self.pool)
        .await?;
        Ok(answered)
    }

    async fn take_due(
        &self,
        bot: BotId,
        now: DateTime<Utc>,
        retry: DateTime<Utc>,
    ) -> Result<Vec<(Uuid, Proposal)>> {
        let mut rows = sqlx::query!(
            r#"
            UPDATE bot_initiative_proposal AS proposal
            SET postponed_until = $3
            FROM (
                SELECT id FROM bot_initiative_proposal
                WHERE bot_id = $1 AND state = 'postponed' AND postponed_until <= $2
                ORDER BY postponed_until, brought_at, position
                LIMIT $4
                FOR UPDATE SKIP LOCKED
            ) AS due
            WHERE proposal.id = due.id
            RETURNING proposal.id, proposal.kind, proposal.title, proposal.body, proposal.offer,
                      proposal.brought_at, proposal.position
            "#,
            bot.as_uuid(),
            now,
            retry,
            MOST_RETURNED,
        )
        .fetch_all(&self.pool)
        .await?;
        // In the order they were first brought: the update returns them in any.
        rows.sort_by_key(|row| (row.brought_at, row.position));
        rows.into_iter()
            .map(|row| {
                let proposal = Proposal {
                    kind: row.kind.parse().context("a proposal's kind")?,
                    title: row.title,
                    text: row.body,
                    offer: row.offer,
                };
                Ok((row.id, proposal))
            })
            .collect()
    }

    async fn returned(&self, proposals: &[Uuid], posted: &Posted) -> Result<()> {
        // One its owner answered while it was being posted stays answered, and
        // one they reopened stays open: the new message shows both.
        sqlx::query!(
            r#"
            WITH returned AS (
                UPDATE bot_initiative_proposal
                SET message_id = $2, postponed_until = NULL,
                    state = CASE state WHEN 'postponed' THEN 'open' ELSE state END,
                    position = ARRAY_POSITION($1, id)
                WHERE id = ANY($1)
                RETURNING bot_id
            )
            UPDATE bot_background_initiative
            SET last_proposal = $3,
                recent_proposals = (ARRAY[$3] || recent_proposals)[1:$4]
            WHERE bot_id IN (SELECT bot_id FROM returned)
            "#,
            proposals,
            posted.message_id,
            posted.text,
            RECENT,
        )
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn refused(&self, bot: BotId) -> Result<Vec<Refusal>> {
        let rows = sqlx::query!(
            r#"
            SELECT id, kind, title, similar_too FROM bot_initiative_refusal
            WHERE bot_id = $1
            ORDER BY created_at DESC, id
            LIMIT $2
            "#,
            bot.as_uuid(),
            MOST_REFUSALS,
        )
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter()
            .map(|row| {
                Ok(Refusal {
                    id: row.id,
                    kind: row.kind.parse().context("a refusal's kind")?,
                    title: row.title,
                    similar: row.similar_too,
                })
            })
            .collect()
    }

    async fn forget_refusal(&self, owner: &RoxUserIdStr<'static>, refusal: Uuid) -> Result<bool> {
        let forgotten = sqlx::query!(
            r#"
            DELETE FROM bot_initiative_refusal AS refusal
            USING bots AS bot
            WHERE refusal.id = $1 AND bot.id = refusal.bot_id AND bot.owner_user_id = $2
              AND bot.personal AND bot.deleted_at IS NULL
            "#,
            refusal,
            owner.as_ref(),
        )
        .execute(&self.pool)
        .await?;
        Ok(forgotten.rows_affected() > 0)
    }

    async fn looked(&self, bot: BotId, look: &LookRecord) -> Result<()> {
        sqlx::query!(
            r#"
            WITH old AS (
                DELETE FROM bot_initiative_look
                WHERE bot_id = $1 AND at < $2::TIMESTAMPTZ - INTERVAL '30 days'
            )
            INSERT INTO bot_initiative_look (bot_id, at, reason, outcome, note)
            VALUES ($1, $2, $3, $4, $5)
            ON CONFLICT (bot_id, at) DO NOTHING
            "#,
            bot.as_uuid(),
            look.at,
            look.reason.as_ref(),
            look.outcome.as_ref(),
            look.note,
        )
        .execute(&self.pool)
        .await?;
        Ok(())
    }

    async fn looks(&self, bot: BotId) -> Result<Vec<LookRecord>> {
        let rows = sqlx::query!(
            r#"
            SELECT at, reason, outcome, note FROM bot_initiative_look
            WHERE bot_id = $1
            ORDER BY at DESC
            LIMIT $2
            "#,
            bot.as_uuid(),
            SHOWN_LOOKS,
        )
        .fetch_all(&self.pool)
        .await?;
        rows.into_iter()
            .map(|row| {
                Ok(LookRecord {
                    at: row.at,
                    reason: row.reason.parse().context("a look's reason")?,
                    outcome: row.outcome.parse().context("a look's outcome")?,
                    note: row.note,
                })
            })
            .collect()
    }
}
