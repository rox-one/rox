use uuid::Uuid;

use crate::{FusionAuthClient, Result};

mod refresh;
mod revoke;
mod sso;
#[cfg(test)]
mod test;

/// A device signed in to this application: one refresh token.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ApplicationSession {
    /// Id of the refresh token, which its access tokens carry as `sid`.
    pub id: Uuid,
    /// The device's name, where the sign-in gave one.
    pub device_name: Option<String>,
    /// When the refresh token was last used, or issued if never used.
    /// Milliseconds since the epoch.
    pub last_active_ms: Option<i64>,
}

impl FusionAuthClient {
    /// Refreshes a JWT token using the provided access and refresh tokens.
    #[tracing::instrument(skip(self, access_token, refresh_token), fields(application_id=%self.client_id, fusion_auth_base_url=%self.fusion_auth_base_url))]
    pub async fn refresh_token(
        &self,
        access_token: &str,
        refresh_token: &str,
    ) -> Result<(String, String)> {
        refresh::refresh_token(
            &self.unauth_client,
            &self.fusion_auth_base_url,
            access_token,
            refresh_token,
        )
        .await
    }

    /// Complete a one-time session-code login. Ordinary JWT refresh deliberately
    /// does not audit a new login; this distinct persistence boundary does.
    #[tracing::instrument(skip(self, access_token, refresh_token), fields(application_id=%self.client_id, fusion_auth_base_url=%self.fusion_auth_base_url))]
    pub async fn complete_session_login(
        &self,
        access_token: &str,
        refresh_token: &str,
    ) -> Result<(String, String)> {
        let tokens = self.refresh_token(access_token, refresh_token).await?;
        self.audit_completed_login(&tokens.0).await?;
        Ok(tokens)
    }

    /// Revokes a refresh token so it can no longer be exchanged.
    #[tracing::instrument(skip_all, err, fields(application_id=%self.client_id, fusion_auth_base_url=%self.fusion_auth_base_url))]
    pub async fn revoke_refresh_token(&self, refresh_token: &str) -> Result<()> {
        revoke::revoke_refresh_token(&self.auth_client, &self.fusion_auth_base_url, refresh_token)
            .await
    }

    /// Ends every SSO session the user has, so the next `/oauth2/authorize`
    /// in any browser asks them to sign in again. Their application refresh
    /// tokens, which keep each device signed in to Macro, are left alone.
    /// Returns how many sessions it ended. Stops at the first failure.
    #[tracing::instrument(skip(self), err, fields(application_id=%self.client_id, fusion_auth_base_url=%self.fusion_auth_base_url, sso_sessions = tracing::field::Empty))]
    pub async fn end_sso_sessions(&self, user_id: &str) -> Result<usize> {
        let ids: Vec<Uuid> =
            sso::refresh_tokens(&self.auth_client, &self.fusion_auth_base_url, user_id)
                .await?
                .into_iter()
                .filter(|token| token.application_id.is_none())
                .map(|token| token.id)
                .collect();
        tracing::Span::current().record("sso_sessions", ids.len());

        for id in &ids {
            sso::revoke_refresh_token_by_id(&self.auth_client, &self.fusion_auth_base_url, *id)
                .await?;
        }

        Ok(ids.len())
    }

    /// The devices the user is signed in on, newest first. SSO sessions and
    /// other applications are left out.
    #[tracing::instrument(skip_all, err, fields(application_id=%self.client_id, fusion_auth_base_url=%self.fusion_auth_base_url))]
    pub async fn application_sessions(&self, user_id: &str) -> Result<Vec<ApplicationSession>> {
        let tokens =
            sso::refresh_tokens(&self.auth_client, &self.fusion_auth_base_url, user_id).await?;
        Ok(tokens
            .into_iter()
            .filter(|token| {
                token
                    .application_id
                    .is_some_and(|id| id.to_string().eq_ignore_ascii_case(&self.client_id))
            })
            .map(|token| ApplicationSession {
                id: token.id,
                device_name: token.meta_data.device.name,
                last_active_ms: token
                    .meta_data
                    .device
                    .last_accessed_instant
                    .or(token.insert_instant),
            })
            .collect())
    }

    /// Signs one device out: its refresh token stops working, and its access
    /// token runs until it expires. A session that is already gone counts as
    /// ended. The caller checks that the session belongs to the user.
    #[tracing::instrument(skip_all, err, fields(application_id=%self.client_id, fusion_auth_base_url=%self.fusion_auth_base_url))]
    pub async fn end_application_session(&self, session_id: Uuid) -> Result<()> {
        sso::revoke_refresh_token_by_id(&self.auth_client, &self.fusion_auth_base_url, session_id)
            .await
    }
}
