//! The devices a person is signed in on, and signing them out.
//!
//! Each device holds a FusionAuth refresh token. Ending a session revokes that
//! token; an access token the device already has runs until it expires.

use std::{sync::Arc, time::Duration};

use fusionauth::{FusionAuthClient, error::FusionAuthClientError, jwt::ApplicationSession};
use futures::{StreamExt, TryStreamExt};
use rox_auth::middleware::decode_jwt::{JwtValidationArgs, fusionauth_session_of_access_token};
use uuid::Uuid;

/// FusionAuth's client has no timeout, and a person waits for each of these.
const LIST_DEADLINE: Duration = Duration::from_secs(10);
const END_DEADLINE: Duration = Duration::from_secs(30);
const PARALLEL_REVOCATIONS: usize = 8;

#[derive(Debug, thiserror::Error)]
pub enum LoginSessionsError {
    #[error("the login server did not answer in time")]
    TimedOut,
    #[error("the login server refused the request")]
    FusionAuth(#[from] FusionAuthClientError),
}

/// Reads and ends the login sessions FusionAuth keeps for this application.
#[derive(Clone)]
pub struct LoginSessions {
    client: Arc<FusionAuthClient>,
    jwt: JwtValidationArgs,
}

impl LoginSessions {
    pub fn new(client: Arc<FusionAuthClient>, jwt: JwtValidationArgs) -> Self {
        Self { client, jwt }
    }

    /// The session `access_token` belongs to, if it is `fusion_user_id`'s.
    pub fn current(&self, access_token: &str, fusion_user_id: &str) -> Option<Uuid> {
        fusionauth_session_of_access_token(access_token, fusion_user_id, &self.jwt)?
            .parse()
            .ok()
    }

    /// The user's sessions apart from `current`. Connected apps that sign in
    /// through this application, such as MCP clients, are among them.
    pub async fn others(
        &self,
        fusion_user_id: &str,
        current: Uuid,
    ) -> Result<Vec<ApplicationSession>, LoginSessionsError> {
        let mut sessions = within(
            LIST_DEADLINE,
            self.client.application_sessions(fusion_user_id),
        )
        .await?;
        sessions.retain(|session| session.id != current);
        Ok(sessions)
    }

    /// Ends `session`. Answers `false`, and ends nothing, when it is not one of
    /// the user's sessions apart from `current`.
    pub async fn end_one(
        &self,
        fusion_user_id: &str,
        current: Uuid,
        session: Uuid,
    ) -> Result<bool, LoginSessionsError> {
        let others = self.others(fusion_user_id, current).await?;
        if !others.iter().any(|other| other.id == session) {
            return Ok(false);
        }
        self.end_sso(fusion_user_id).await?;
        self.end(vec![session]).await?;
        Ok(true)
    }

    /// Ends every session of the user apart from `current`. The list is read
    /// after the SSO sessions end, or it could miss a session one just started.
    pub async fn end_others(
        &self,
        fusion_user_id: &str,
        current: Uuid,
    ) -> Result<(), LoginSessionsError> {
        self.end_sso(fusion_user_id).await?;
        let others = self.others(fusion_user_id, current).await?;
        self.end(others.into_iter().map(|session| session.id).collect())
            .await
    }

    /// A browser with a live SSO session could sign in again without asking
    /// who is there, and FusionAuth does not say which device holds one, so all
    /// of them end.
    async fn end_sso(&self, fusion_user_id: &str) -> Result<(), LoginSessionsError> {
        within(END_DEADLINE, self.client.end_sso_sessions(fusion_user_id)).await?;
        Ok(())
    }

    async fn end(&self, sessions: Vec<Uuid>) -> Result<(), LoginSessionsError> {
        within(END_DEADLINE, async {
            futures::stream::iter(sessions)
                .map(|session| self.client.end_application_session(session))
                .buffer_unordered(PARALLEL_REVOCATIONS)
                .try_collect::<()>()
                .await
        })
        .await
    }
}

async fn within<T>(
    deadline: Duration,
    request: impl Future<Output = Result<T, FusionAuthClientError>>,
) -> Result<T, LoginSessionsError> {
    Ok(tokio::time::timeout(deadline, request)
        .await
        .map_err(|_| LoginSessionsError::TimedOut)??)
}
