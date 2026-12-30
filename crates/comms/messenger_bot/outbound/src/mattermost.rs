//! Mattermost connection preflight, not a registered messenger.
//!
//! <https://docs.mattermost.com/developers/integrate/reference/bot-accounts>
//! Requires a dedicated bot and an explicitly selected team channel. Does not
//! store credentials, read messages, open an event stream, or send messages.

use crate::http::{self, PublicWeb};
use messenger_bot_core::bot::{BotError, BotResult, ConnectFields};
use serde::{Deserialize, de::DeserializeOwned};
use std::time::Duration;

/// Mattermost's verified bot and selected channel, without credentials or
/// profile data. This only proves access at the time of the preflight.
pub struct VerifiedChannel {
    /// API root on the server which answered.
    pub api_base: String,
    /// ID of the bot authenticated by the supplied token.
    pub bot_id: String,
    /// ID of the selected channel.
    pub channel_id: String,
}

/// A read-only Mattermost enrollment check using the existing HTTPS guard.
pub struct MattermostPreflight {
    web: PublicWeb,
}

#[derive(Deserialize)]
struct Me {
    id: String,
    #[serde(default)]
    is_bot: bool,
    roles: String,
    delete_at: i64,
}

#[derive(Deserialize)]
struct Membership {
    user_id: String,
    channel_id: String,
    scheme_admin: bool,
}

#[derive(Deserialize)]
struct Channel {
    id: String,
    #[serde(rename = "type")]
    kind: String,
    delete_at: i64,
}

fn valid_id(id: &str) -> bool {
    id.len() == 26 && id.bytes().all(|byte| byte.is_ascii_alphanumeric())
}

impl MattermostPreflight {
    /// Uses the public-only web client; no private address or redirect bypass.
    pub const fn new(web: PublicWeb) -> Self {
        Self { web }
    }

    /// Check only a dedicated ordinary bot member of one existing team
    /// channel. The caller must independently verify administrator policies,
    /// ownership, and authorization before any later enrollment.
    #[tracing::instrument(name = "mattermost.preflight", skip_all, fields(outcome))]
    pub async fn verify(
        &self,
        fields: &ConnectFields,
        channel_id: &str,
    ) -> BotResult<VerifiedChannel> {
        let result = self.verify_channel(fields, channel_id).await;
        tracing::Span::current().record(
            "outcome",
            match &result {
                Ok(_) => "ok",
                Err(error) => error.current_context().code(),
            },
        );
        result
    }

    async fn verify_channel(
        &self,
        fields: &ConnectFields,
        channel_id: &str,
    ) -> BotResult<VerifiedChannel> {
        if !valid_id(channel_id) {
            return Err(BotError::Invalid("invalid Mattermost channel ID").into());
        }

        let url = self.web.check(fields.require("server_url")?)?;
        if url.query().is_some() || url.fragment().is_some() {
            return Err(BotError::Invalid(
                "use the Mattermost server URL without query or fragment",
            )
            .into());
        }

        let base = url.as_str().trim_end_matches('/');
        let api = if base.ends_with("/api/v4") {
            base.to_owned()
        } else {
            format!("{base}/api/v4")
        };
        let token = fields.require("token")?;

        let me: Me = self.get(&api, token, "users/me").await?;
        // Only the ordinary system member role is permitted by this pilot.
        // Custom role permission policies still need administrator review.
        if !me.is_bot || me.delete_at != 0 || me.roles.trim() != "system_user" || !valid_id(&me.id)
        {
            return Err(BotError::Rejected {
                code: "bot_not_allowed",
            }
            .into());
        }

        // Reading channel metadata alone does not prove membership.
        let membership: Membership = self
            .get(
                &api,
                token,
                &format!("channels/{channel_id}/members/{}", me.id),
            )
            .await?;
        if membership.channel_id != channel_id
            || membership.user_id != me.id
            || membership.scheme_admin
        {
            return Err(BotError::Rejected {
                code: "bot_not_allowed",
            }
            .into());
        }

        let channel: Channel = self
            .get(&api, token, &format!("channels/{channel_id}"))
            .await?;
        if channel.id != channel_id
            || channel.delete_at != 0
            || !matches!(channel.kind.as_str(), "O" | "P")
        {
            return Err(BotError::Rejected {
                code: "chat_not_found",
            }
            .into());
        }

        Ok(VerifiedChannel {
            api_base: api,
            bot_id: me.id,
            channel_id: channel.id,
        })
    }

    async fn get<T: DeserializeOwned>(&self, api: &str, token: &str, path: &str) -> BotResult<T> {
        let url = self.web.check(&format!("{api}/{path}"))?;
        let response = http::send(self.web.client().get(url).bearer_auth(token)).await?;
        match response.status().as_u16() {
            200 => http::json(response).await,
            401 => Err(BotError::Unauthorized.into()),
            403 => Err(BotError::Rejected {
                code: "bot_not_allowed",
            }
            .into()),
            404 => Err(BotError::Rejected {
                code: "chat_not_found",
            }
            .into()),
            429 => Err(BotError::RateLimited {
                retry_after: Duration::from_secs(30),
            }
            .into()),
            500.. => Err(BotError::Unclear.into()),
            _ => Err(BotError::Rejected {
                code: "messenger_refused",
            }
            .into()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::collections::BTreeMap;
    use wiremock::{
        Mock, MockServer, ResponseTemplate,
        matchers::{header, method, path},
    };

    const BOT: &str = "aaaaaaaaaaaaaaaaaaaaaaaaaa";
    const CHANNEL: &str = "bbbbbbbbbbbbbbbbbbbbbbbbbb";

    fn fields(server: &str) -> ConnectFields {
        ConnectFields::new(BTreeMap::from([
            ("server_url".to_owned(), server.to_owned()),
            ("token".to_owned(), "fixture-token".to_owned()),
        ]))
    }

    async fn identify(server: &MockServer, is_bot: bool, roles: &str) {
        Mock::given(method("GET"))
            .and(path("/mattermost/api/v4/users/me"))
            .and(header("Authorization", "Bearer fixture-token"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "id": BOT, "is_bot": is_bot, "roles": roles, "delete_at": 0,
                "display_name": "not-returned"
            })))
            .expect(1)
            .mount(server)
            .await;
    }

    #[tokio::test]
    async fn checks_only_one_bot_and_its_selected_active_team_channel() {
        let server = MockServer::start().await;
        identify(&server, true, "system_user").await;
        Mock::given(method("GET"))
            .and(path(format!(
                "/mattermost/api/v4/channels/{CHANNEL}/members/{BOT}"
            )))
            .and(header("Authorization", "Bearer fixture-token"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "user_id": BOT, "channel_id": CHANNEL, "scheme_admin": false
            })))
            .expect(1)
            .mount(&server)
            .await;
        Mock::given(method("GET"))
            .and(path(format!("/mattermost/api/v4/channels/{CHANNEL}")))
            .and(header("Authorization", "Bearer fixture-token"))
            .respond_with(ResponseTemplate::new(200).set_body_json(json!({
                "id": CHANNEL, "type": "P", "delete_at": 0
            })))
            .expect(1)
            .mount(&server)
            .await;

        let result = MattermostPreflight::new(PublicWeb::local())
            .verify(&fields(&format!("{}/mattermost", server.uri())), CHANNEL)
            .await
            .unwrap();
        assert_eq!(
            result.api_base,
            format!("{}/mattermost/api/v4", server.uri())
        );
        assert_eq!(result.bot_id, BOT);
        assert_eq!(result.channel_id, CHANNEL);
        assert_eq!(server.received_requests().await.unwrap().len(), 3);
    }

    #[tokio::test]
    async fn rejects_human_or_privileged_credentials_before_channel_access() {
        for (is_bot, roles) in [(false, "system_user"), (true, "system_user system_admin")] {
            let server = MockServer::start().await;
            identify(&server, is_bot, roles).await;
            let error = MattermostPreflight::new(PublicWeb::local())
                .verify(
                    &fields(&format!("{}/mattermost/api/v4", server.uri())),
                    CHANNEL,
                )
                .await
                .err()
                .unwrap();
            assert_eq!(error.current_context().code(), "bot_not_allowed");
            assert_eq!(server.received_requests().await.unwrap().len(), 1);
        }
    }

    #[tokio::test]
    async fn missing_membership_stops_before_reading_channel() {
        let server = MockServer::start().await;
        identify(&server, true, "system_user").await;
        Mock::given(method("GET"))
            .and(path(format!(
                "/mattermost/api/v4/channels/{CHANNEL}/members/{BOT}"
            )))
            .respond_with(ResponseTemplate::new(403))
            .expect(1)
            .mount(&server)
            .await;
        let error = MattermostPreflight::new(PublicWeb::local())
            .verify(&fields(&format!("{}/mattermost", server.uri())), CHANNEL)
            .await
            .err()
            .unwrap();
        assert_eq!(error.current_context().code(), "bot_not_allowed");
        assert_eq!(server.received_requests().await.unwrap().len(), 2);
    }

    #[tokio::test]
    async fn invalid_channel_or_private_server_is_rejected_without_network() {
        let server = MockServer::start().await;
        let error = MattermostPreflight::new(PublicWeb::local())
            .verify(&fields(&server.uri()), "../users/me")
            .await
            .err()
            .unwrap();
        assert!(matches!(error.current_context(), BotError::Invalid(_)));
        assert!(server.received_requests().await.unwrap().is_empty());

        let error = MattermostPreflight::new(PublicWeb::new(Vec::new()).unwrap())
            .verify(&fields("https://127.0.0.1"), CHANNEL)
            .await
            .err()
            .unwrap();
        assert!(matches!(error.current_context(), BotError::Invalid(_)));
    }

    #[tokio::test]
    async fn redirects_do_not_forward_bot_token() {
        let server = MockServer::start().await;
        let destination = MockServer::start().await;
        Mock::given(method("GET"))
            .and(path("/mattermost/api/v4/users/me"))
            .respond_with(ResponseTemplate::new(302).insert_header("Location", destination.uri()))
            .expect(1)
            .mount(&server)
            .await;
        let error = MattermostPreflight::new(PublicWeb::local())
            .verify(&fields(&format!("{}/mattermost", server.uri())), CHANNEL)
            .await
            .err()
            .unwrap();
        assert_eq!(error.current_context().code(), "messenger_refused");
        assert!(destination.received_requests().await.unwrap().is_empty());
    }
}
