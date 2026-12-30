use uuid::Uuid;

use crate::{AuthedClient, Result, error::FusionAuthClientError};

/// What a refresh token says about the session it keeps. The token itself is
/// left unread.
#[derive(serde::Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RefreshTokenSummary {
    pub(crate) id: Uuid,
    /// Absent for an SSO session.
    pub(crate) application_id: Option<Uuid>,
    /// Milliseconds since the epoch.
    pub(crate) insert_instant: Option<i64>,
    #[serde(default)]
    pub(crate) meta_data: RefreshTokenMetaData,
}

#[derive(serde::Deserialize, Debug, Default)]
pub(crate) struct RefreshTokenMetaData {
    #[serde(default)]
    pub(crate) device: RefreshTokenDevice,
}

#[derive(serde::Deserialize, Debug, Default)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RefreshTokenDevice {
    pub(crate) name: Option<String>,
    /// Milliseconds since the epoch.
    pub(crate) last_accessed_instant: Option<i64>,
}

#[derive(serde::Deserialize, Debug)]
#[serde(rename_all = "camelCase")]
struct RefreshTokensResponse {
    #[serde(default)]
    refresh_tokens: Vec<RefreshTokenSummary>,
}

/// The user's refresh tokens: one for each device signed in to an application,
/// and one with no application for each SSO session (the `fusionauth.sso`
/// cookie). FusionAuth answers the newest 1,000.
/// https://fusionauth.io/docs/apis/jwt/retrieve-refresh-tokens
/// Valid responses: 200, 401, 500, 503
pub(crate) async fn refresh_tokens(
    client: &AuthedClient,
    base_url: &str,
    user_id: &str,
) -> Result<Vec<RefreshTokenSummary>> {
    let res = client
        .client()
        .get(format!("{base_url}/api/jwt/refresh"))
        .query(&[("userId", user_id)])
        .send()
        .await
        .map_err(FusionAuthClientError::transport)?;

    if res.status() != reqwest::StatusCode::OK {
        return Err(FusionAuthClientError::unexpected_response(res).await);
    }

    let body = res
        .json::<RefreshTokensResponse>()
        .await
        .map_err(FusionAuthClientError::transport)?;

    Ok(body.refresh_tokens)
}

/// Revokes one refresh token by id. A token FusionAuth does not know counts as
/// revoked, so callers can retry.
/// https://fusionauth.io/docs/apis/jwt/revoke-refresh-tokens
/// Valid responses: 200, 401, 404, 500, 503
pub(crate) async fn revoke_refresh_token_by_id(
    client: &AuthedClient,
    base_url: &str,
    token_id: Uuid,
) -> Result<()> {
    let res = client
        .client()
        .delete(format!("{base_url}/api/jwt/refresh/{token_id}"))
        .send()
        .await
        .map_err(FusionAuthClientError::transport)?;

    match res.status() {
        reqwest::StatusCode::OK | reqwest::StatusCode::NOT_FOUND => Ok(()),
        _ => Err(FusionAuthClientError::unexpected_response(res).await),
    }
}
