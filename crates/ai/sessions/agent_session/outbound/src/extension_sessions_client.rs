//! Opens extensions' sessions through the agent harness service.

use std::{future::Future, pin::Pin};

use agent_session_core::extension_sessions::{
    ExtensionSessionError, ExtensionSessions, OpenExtensionSession,
};
use reqwest::StatusCode;
use rox_auth::constant::INTERNAL_API_KEY_HEADER;

use super::coding_agents_client::{CodingAgentsClient, bounded_body};

#[cfg(test)]
mod test;

const PATH: &str = "internal/extension-sessions";

impl CodingAgentsClient {
    #[tracing::instrument(
        name = "extension_session.request",
        skip_all,
        fields(agent_session.id = %command.session_id, bot.id = %command.agent_id),
        err
    )]
    async fn open_extension_session(
        &self,
        command: &OpenExtensionSession,
    ) -> Result<(), ExtensionSessionError> {
        let url = self
            .base_url
            .join(PATH)
            .map_err(|_| ExtensionSessionError::OutcomeUnknown)?;
        let mut headers = reqwest::header::HeaderMap::new();
        rox_tower_layers::inject_trace_headers(&mut headers);
        let response = self
            .client
            .post(url)
            .json(command)
            .headers(headers)
            .header(INTERNAL_API_KEY_HEADER, self.internal_key.clone())
            .send()
            .await
            .map_err(|_| ExtensionSessionError::OutcomeUnknown)?;
        let status = response.status();
        if status == StatusCode::CREATED {
            return Ok(());
        }
        // Anything that is not the route's own refusal says nothing about the session.
        let body = bounded_body(response)
            .await
            .map_err(|_| ExtensionSessionError::OutcomeUnknown)?;
        Err(if status.is_client_error() {
            serde_json::from_slice(&body).unwrap_or(ExtensionSessionError::OutcomeUnknown)
        } else {
            ExtensionSessionError::OutcomeUnknown
        })
    }
}

impl ExtensionSessions for CodingAgentsClient {
    fn open(
        &self,
        command: OpenExtensionSession,
    ) -> Pin<Box<dyn Future<Output = Result<(), ExtensionSessionError>> + Send + '_>> {
        Box::pin(async move { self.open_extension_session(&command).await })
    }
}
