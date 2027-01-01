#[cfg(test)]
mod test;

use gitlab_core::models::{
    GitlabAccount, GitlabConnection, GitlabHost, StoredGitlabConnection,
};
use gitlab_core::ports::GitlabConnectionsRepo;
use rox_kms::{KmsCiphertext, KmsKeyArn, SchemeVersion, SealedDirect};
use rox_user_id::user_id::RoxUserIdStr;
use sqlx::PgPool;

/// Connections in `gitlab_connections`, one row per person.
#[derive(Clone)]
pub struct PgGitlabConnections {
    pool: PgPool,
}

impl PgGitlabConnections {
    /// Read and write connections through `pool`.
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

/// Why a connection could not be read or written.
#[derive(Debug, thiserror::Error)]
pub enum GitlabConnectionsError {
    /// The database failed.
    #[error("gitlab connections storage failed")]
    Database(#[from] sqlx::Error),
    /// A row holds a host this build does not accept.
    #[error("a stored gitlab host is invalid")]
    InvalidHost,
}

impl GitlabConnectionsRepo for PgGitlabConnections {
    type Err = GitlabConnectionsError;

    async fn save(
        &self,
        user_id: &RoxUserIdStr<'_>,
        host: &GitlabHost,
        account: &GitlabAccount,
        token: &SealedDirect,
    ) -> Result<GitlabConnection, Self::Err> {
        let updated_at = sqlx::query_scalar!(
            r#"
            INSERT INTO gitlab_connections (
                user_id,
                host,
                username,
                token_expires_on,
                token_ciphertext,
                encryption_version,
                kms_key_id
            )
            VALUES ($1, $2, $3, $4, $5, $6, $7)
            ON CONFLICT (user_id) DO UPDATE SET
                host               = EXCLUDED.host,
                username           = EXCLUDED.username,
                token_expires_on   = EXCLUDED.token_expires_on,
                token_ciphertext   = EXCLUDED.token_ciphertext,
                encryption_version = EXCLUDED.encryption_version,
                kms_key_id         = EXCLUDED.kms_key_id,
                updated_at         = NOW()
            RETURNING updated_at
            "#,
            user_id.as_ref(),
            host.as_str(),
            account.username,
            account.token_expires_on,
            &token.ciphertext as &KmsCiphertext,
            token.version as SchemeVersion,
            &token.kms_key_id as &KmsKeyArn,
        )
        .fetch_one(&self.pool)
        .await?;

        Ok(GitlabConnection {
            host: host.clone(),
            username: account.username.clone(),
            token_expires_on: account.token_expires_on,
            updated_at,
        })
    }

    async fn find(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> Result<Option<StoredGitlabConnection>, Self::Err> {
        let row = sqlx::query!(
            r#"
            SELECT
                host,
                username,
                token_expires_on,
                token_ciphertext AS "token_ciphertext: KmsCiphertext",
                encryption_version AS "encryption_version: SchemeVersion",
                kms_key_id AS "kms_key_id: KmsKeyArn",
                updated_at
            FROM gitlab_connections
            WHERE user_id = $1
            "#,
            user_id.as_ref(),
        )
        .fetch_optional(&self.pool)
        .await?;

        row.map(|row| {
            Ok(StoredGitlabConnection {
                connection: GitlabConnection {
                    host: GitlabHost::parse(&row.host)
                        .map_err(|_| GitlabConnectionsError::InvalidHost)?,
                    username: row.username,
                    token_expires_on: row.token_expires_on,
                    updated_at: row.updated_at,
                },
                token: SealedDirect {
                    ciphertext: row.token_ciphertext,
                    kms_key_id: row.kms_key_id,
                    version: row.encryption_version,
                },
            })
        })
        .transpose()
    }

    async fn delete(&self, user_id: &RoxUserIdStr<'_>) -> Result<(), Self::Err> {
        sqlx::query!(
            "DELETE FROM gitlab_connections WHERE user_id = $1",
            user_id.as_ref(),
        )
        .execute(&self.pool)
        .await?;
        Ok(())
    }
}
