use super::*;
use std::collections::HashMap;
use std::sync::Mutex;
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{body_string_contains, header as matches_header, method, path},
};

#[derive(Default)]
struct Attempts(Mutex<HashMap<Uuid, PendingYandexMail>>);
#[async_trait::async_trait]
impl YandexPendingStore for Attempts {
    async fn insert(&self, pending: PendingYandexMail) -> Result<(), YandexMailError> {
        self.0.lock().unwrap().insert(pending.attempt_id(), pending);
        Ok(())
    }
    async fn claim(
        &self,
        attempt: Uuid,
        owner: Uuid,
        now: i64,
    ) -> Result<PendingYandexMail, YandexMailError> {
        let mut rows = self.0.lock().unwrap();
        if !rows
            .get(&attempt)
            .is_some_and(|p| p.owner() == owner && now < p.expires_at())
        {
            return Err(YandexMailError::InvalidAttempt);
        }
        rows.remove(&attempt).ok_or(YandexMailError::InvalidAttempt)
    }
}
fn config() -> YandexMailConfig {
    YandexMailConfig::from_values(
        Some("synthetic-client"),
        Some("synthetic-secret"),
        Some("alias/test-yandex"),
    )
    .unwrap()
    .unwrap()
}
fn flow(server: &MockServer) -> YandexMailFlow {
    let mut flow = YandexMailFlow::new(
        config(),
        "synthetic-state-secret-longer-than-thirty-two-bytes",
    )
    .unwrap();
    // Only tests can replace fixed production URLs.
    flow.authorize_url = Url::parse(&format!("{}/authorize", server.uri())).unwrap();
    flow.token_url = Url::parse(&format!("{}/token", server.uri())).unwrap();
    flow.userinfo_url = Url::parse(&format!("{}/info", server.uri())).unwrap();
    flow.revoke_url = Url::parse(&format!("{}/revoke_token", server.uri())).unwrap();
    flow
}
fn response_tokens() -> serde_json::Value {
    serde_json::json!({"token_type":"bearer","access_token":"synthetic-access","refresh_token":"synthetic-refresh","expires_in":3600})
}
fn userinfo(subject: &str, email: &str) -> serde_json::Value {
    serde_json::json!({"id":subject,"default_email":email,"client_id":"synthetic-client"})
}
#[test]
fn config_is_empty_by_default_and_rejects_partial_values_without_leakage() {
    assert!(
        YandexMailConfig::from_values(None, None, None)
            .unwrap()
            .is_none()
    );
    let partial = YandexMailConfig::from_values(None, Some("synthetic-secret"), None);
    let error = partial.err().unwrap();
    assert_eq!(error, YandexMailError::InvalidConfiguration);
    assert!(!error.to_string().contains("synthetic-secret"));
}
#[tokio::test]
async fn signed_pkce_callback_is_owner_bound_and_consumed_once() {
    let server = MockServer::start().await;
    let flow = flow(&server);
    let store = Attempts::default();
    let owner = Uuid::now_v7();
    let now = Utc::now();
    let start = flow.begin(&store, owner, None, now).await.unwrap();
    let params: HashMap<_, _> = start.authorization_url.query_pairs().into_owned().collect();
    assert_eq!(params["scope"], "login:email,mail:imap_full,mail:smtp");
    assert_eq!(params["code_challenge_method"], "S256");
    assert_eq!(params["redirect_uri"], REDIRECT_URI);
    assert_eq!(params["device_id"], start.attempt_id.to_string());
    assert!(
        !start
            .authorization_url
            .as_str()
            .contains("synthetic-secret")
    );
    let verifier = store.0.lock().unwrap()[&start.attempt_id]
        .verifier()
        .to_owned();
    assert!(!start.authorization_url.as_str().contains(&verifier));
    assert_eq!(
        params["code_challenge"],
        URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()))
    );
    Mock::given(method("POST"))
        .and(path("/token"))
        .and(body_string_contains("grant_type=authorization_code"))
        .and(body_string_contains(format!("code_verifier={verifier}")))
        .respond_with(ResponseTemplate::new(200).set_body_json(response_tokens()))
        .expect(1)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/info"))
        .and(matches_header("authorization", "OAuth synthetic-access"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(userinfo("provider-id", "mailbox@example.com")),
        )
        .expect(1)
        .mount(&server)
        .await;
    assert_eq!(
        flow.complete_callback(
            &store,
            &format!("X{}", params["state"]),
            "synthetic-code",
            now
        )
        .await
        .err(),
        Some(YandexMailError::InvalidState)
    );
    let grant = flow
        .complete_callback(&store, &params["state"], "synthetic-code", now)
        .await
        .unwrap();
    assert_eq!(grant.owner, owner);
    assert_eq!(grant.identity.email, "mailbox@example.com");
    assert_eq!(grant.identity.subject, "provider-id");
    assert_eq!(
        flow.complete_callback(&store, &params["state"], "synthetic-code", now)
            .await
            .err(),
        Some(YandexMailError::InvalidAttempt)
    );
    let expired = flow.begin(&store, owner, None, now).await.unwrap();
    let state = expired
        .authorization_url
        .query_pairs()
        .find(|(k, _)| k == "state")
        .unwrap()
        .1
        .into_owned();
    assert_eq!(
        flow.complete_callback(
            &store,
            &state,
            "synthetic-code",
            now + Duration::minutes(11)
        )
        .await
        .err(),
        Some(YandexMailError::InvalidState)
    );
}
#[tokio::test]
async fn refresh_refuses_changed_identity_and_scope_downgrade() {
    let server = MockServer::start().await;
    let flow = flow(&server);
    Mock::given(method("POST"))
        .and(path("/token"))
        .and(body_string_contains("grant_type=refresh_token"))
        .respond_with(ResponseTemplate::new(200).set_body_json(response_tokens()))
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/info"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(userinfo("different-id", "mailbox@example.com")),
        )
        .mount(&server)
        .await;
    let identity = YandexIdentity {
        subject: "provider-id".into(),
        email: "mailbox@example.com".into(),
    };
    assert_eq!(
        flow.refresh_verified(
            &identity,
            &SecretString::new("synthetic-refresh".into()),
            Utc::now()
        )
        .await
        .err(),
        Some(YandexMailError::InvalidIdentity)
    );
    let mut reduced = response_tokens();
    reduced["scope"] = serde_json::json!("login:email mail:imap_full");
    let wire: TokenWire = serde_json::from_value(reduced).unwrap();
    assert_eq!(
        wire.validate(Utc::now()).err(),
        Some(YandexMailError::MissingPermissions)
    );
}
#[tokio::test]
async fn revocation_uses_access_token_and_reports_provider_limitation() {
    let server = MockServer::start().await;
    let flow = flow(&server);
    Mock::given(method("POST"))
        .and(path("/revoke_token"))
        .and(body_string_contains("access_token=synthetic-access"))
        .respond_with(ResponseTemplate::new(200).set_body_json(serde_json::json!({"status":"ok"})))
        .expect(1)
        .mount(&server)
        .await;
    assert!(
        flow.revoke(&SecretString::new("synthetic-access".into()))
            .await
            .is_ok()
    );
    assert_eq!(
        classify_error(
            StatusCode::BAD_REQUEST,
            b"{\"error\":\"unsupported_token_type\"}"
        ),
        YandexMailError::RevocationUnsupported
    );
}
#[tokio::test]
async fn encrypted_refresh_grant_cannot_be_opened_by_other_owner_or_generation() {
    let kms = std::sync::Arc::new(rox_kms::fake::FakeKms::new());
    let cipher = YandexGrantCipher::new(kms, config().token_kms_key_id);
    let identity = YandexIdentity {
        subject: "provider-id".into(),
        email: "mailbox@example.com".into(),
    };
    let mut binding = YandexGrantBinding {
        owner: Uuid::now_v7(),
        link: Uuid::now_v7(),
        generation: 1,
        device_id: Uuid::now_v7(),
        identity: &identity,
    };
    let sealed = cipher
        .seal(&binding, &SecretString::new("synthetic-refresh".into()))
        .await
        .unwrap();
    let secret = cipher.open(&binding, &sealed).await.unwrap();
    assert_eq!(secret.expose(), "synthetic-refresh");
    binding.generation = 2;
    assert!(cipher.open(&binding, &sealed).await.is_err());
    binding.generation = 1;
    binding.owner = Uuid::now_v7();
    assert!(cipher.open(&binding, &sealed).await.is_err());
}

#[test]
fn yandex_state_cannot_be_used_as_existing_account_link_state() {
    use crate::account_link_state::{verify_signed_state, verify_yandex_mail_state};
    let key =
        AccountLinkStateKey::new("synthetic-state-secret-longer-than-thirty-two-bytes").unwrap();
    let state = YandexMailState::new(Uuid::now_v7(), Uuid::now_v7(), 100);
    let signed = sign_yandex_mail_state(&state, &key).unwrap();
    assert!(verify_signed_state(&signed, &key, 99).is_err());
    assert!(verify_yandex_mail_state(&signed, &key, 99).is_ok());
    assert!(verify_yandex_mail_state(&signed, &key, 100).is_err());
}
#[tokio::test]
async fn sealed_pending_verifier_is_bound_to_attempt_owner_expiry_and_device() {
    let cipher = YandexGrantCipher::new(
        std::sync::Arc::new(rox_kms::fake::FakeKms::new()),
        config().token_kms_key_id,
    );
    let owner = Uuid::now_v7();
    let id = Uuid::now_v7();
    let device = Uuid::now_v7();
    let pending = PendingYandexMail::restore(id, owner, 1234, device, "a".repeat(43)).unwrap();
    let sealed = cipher.seal_pending(&pending).await.unwrap();
    let restored = cipher
        .open_pending(id, owner, 1234, device, &sealed)
        .await
        .unwrap();
    assert_eq!(restored.verifier(), pending.verifier());
    assert!(
        cipher
            .open_pending(id, Uuid::now_v7(), 1234, device, &sealed)
            .await
            .is_err()
    );
    assert!(
        cipher
            .open_pending(id, owner, 1235, device, &sealed)
            .await
            .is_err()
    );
    assert!(
        cipher
            .open_pending(id, owner, 1234, Uuid::now_v7(), &sealed)
            .await
            .is_err()
    );
}
struct RefreshStore {
    lease: Mutex<Option<YandexRefreshLease>>,
    committed: Mutex<Option<SealedEnvelope>>,
    accept_commit: bool,
}
#[async_trait::async_trait]
impl YandexGrantStore for RefreshStore {
    async fn claim_refresh(
        &self,
        owner: Uuid,
        link: Uuid,
        sync_generation: i64,
        generation: i64,
    ) -> Result<YandexRefreshLease, YandexMailError> {
        let mut lease = self.lease.lock().unwrap();
        if !lease.as_ref().is_some_and(|l| {
            l.owner == owner
                && l.link == link
                && l.sync_generation == sync_generation
                && l.generation == generation
        }) {
            return Err(YandexMailError::InvalidAttempt);
        }
        lease.take().ok_or(YandexMailError::InvalidAttempt)
    }
    async fn commit_rotated(
        &self,
        _: &YandexRefreshLease,
        sealed: SealedEnvelope,
    ) -> Result<(), YandexMailError> {
        if !self.accept_commit {
            return Err(YandexMailError::InvalidAttempt);
        }
        *self.committed.lock().unwrap() = Some(sealed);
        Ok(())
    }
    async fn release_refresh(
        &self,
        _: &YandexRefreshLease,
        _: bool,
    ) -> Result<(), YandexMailError> {
        Ok(())
    }
}
#[tokio::test]
async fn refreshed_access_is_returned_only_after_rotated_grant_commit() {
    let server = MockServer::start().await;
    let flow = flow(&server);
    Mock::given(method("POST"))
        .and(path("/token"))
        .respond_with(ResponseTemplate::new(200).set_body_json(response_tokens()))
        .expect(2)
        .mount(&server)
        .await;
    Mock::given(method("GET"))
        .and(path("/info"))
        .respond_with(
            ResponseTemplate::new(200)
                .set_body_json(userinfo("provider-id", "mailbox@example.com")),
        )
        .expect(2)
        .mount(&server)
        .await;
    let cipher = YandexGrantCipher::new(
        std::sync::Arc::new(rox_kms::fake::FakeKms::new()),
        config().token_kms_key_id,
    );
    let identity = YandexIdentity {
        subject: "provider-id".into(),
        email: "mailbox@example.com".into(),
    };
    let binding = YandexGrantBinding {
        owner: Uuid::now_v7(),
        link: Uuid::now_v7(),
        generation: 1,
        device_id: Uuid::now_v7(),
        identity: &identity,
    };
    for accept_commit in [false, true] {
        let prior = cipher
            .seal(&binding, &SecretString::new("synthetic-old-refresh".into()))
            .await
            .unwrap();
        let store = RefreshStore {
            lease: Mutex::new(Some(YandexRefreshLease {
                lease_id: Uuid::now_v7(),
                owner: binding.owner,
                owner_user_id: "macro|owner@example.com".into(),
                link: binding.link,
                sync_generation: 1,
                generation: binding.generation,
                device_id: binding.device_id,
                identity: identity.clone(),
                sealed_refresh: prior,
            })),
            committed: Mutex::new(None),
            accept_commit,
        };
        let access = flow
            .refresh_for_link(
                &store,
                &cipher,
                binding.owner,
                binding.link,
                1,
                1,
                Utc::now(),
            )
            .await;
        if accept_commit {
            assert_eq!(access.unwrap().access_token().expose(), "synthetic-access");
            let sealed = store.committed.lock().unwrap().take().unwrap();
            assert_eq!(
                cipher.open(&binding, &sealed).await.unwrap().expose(),
                "synthetic-refresh"
            );
        } else {
            assert_eq!(access.err(), Some(YandexMailError::InvalidAttempt));
            assert!(store.committed.lock().unwrap().is_none());
        }
    }
}
