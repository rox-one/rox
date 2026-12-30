//! Which Macro account a Stripe customer belongs to, and the account's
//! `has_trialed` flag.

use rox_user_id::user_id::RoxUserIdStr;
use sqlx::PgPool;

/// Account lookups by Stripe customer.
#[derive(Debug, Clone)]
pub struct PgStripeIdentity {
    pool: PgPool,
}

impl PgStripeIdentity {
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }

    /// The account whose Stripe customer this is (`User.stripeCustomerId`
    /// is unique).
    #[tracing::instrument(skip(self), err)]
    pub async fn user_for_customer(
        &self,
        customer: &stripe::CustomerId,
    ) -> anyhow::Result<Option<RoxUserIdStr<'static>>> {
        let id = sqlx::query_scalar!(
            r#"SELECT id FROM "User" WHERE "stripeCustomerId" = $1"#,
            customer.as_str(),
        )
        .fetch_optional(&self.pool)
        .await?;
        id.map(|id| {
            RoxUserIdStr::try_from(id)
                .map_err(|error| anyhow::anyhow!("stored user id is invalid: {error:?}"))
        })
        .transpose()
    }

    /// The account that signs in with `address`.
    #[tracing::instrument(skip_all, err)]
    pub async fn user_for_address(
        &self,
        address: &str,
    ) -> anyhow::Result<Option<RoxUserIdStr<'static>>> {
        rox_db_client::user::get::user_id_by_address(&self.pool, address)
            .await?
            .map(|id| {
                RoxUserIdStr::try_from(id)
                    .map_err(|error| anyhow::anyhow!("stored user id is invalid: {error:?}"))
            })
            .transpose()
    }

    /// The address the account signs in with.
    #[tracing::instrument(skip_all, err)]
    pub async fn sign_in_address(&self, user: &RoxUserIdStr<'_>) -> anyhow::Result<String> {
        Ok(rox_db_client::user::get::sign_in_address(&self.pool, user.as_ref()).await?)
    }

    /// Records that the account has used its trial.
    #[tracing::instrument(skip(self, user), err)]
    pub async fn mark_has_trialed(&self, user: &RoxUserIdStr<'_>) -> anyhow::Result<()> {
        sqlx::query!(
            r#"
            UPDATE rox_user SET has_trialed = true
            FROM "User" u
            WHERE u.rox_user_id = rox_user.id AND u.id = $1
            "#,
            user.as_ref(),
        )
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}
