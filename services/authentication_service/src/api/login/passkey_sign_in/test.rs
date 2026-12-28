use super::*;
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use p256::ecdsa::{Signature, SigningKey, signature::Signer};
use sha2::{Digest, Sha256};
use wiremock::{
    Mock, MockServer, ResponseTemplate,
    matchers::{method, path},
};

use crate::rpc::fusionauth_fixture;

const ORIGIN: &str = "https://app.rox.one";
const RP_ID: &str = "app.rox.one";
const CREDENTIAL_ID: &[u8] = b"passkey-of-the-owner";
const EMAIL: &str = "owner@example.com";

/// Authenticator flags: the person touched it, and it verified them.
const PRESENT: u8 = 0x01;
const PRESENT_AND_VERIFIED: u8 = 0x05;

fn config() -> WebAuthnConfig {
    WebAuthnConfig::new(RP_ID, ORIGIN)
}

fn signing_key(seed: u8) -> SigningKey {
    SigningKey::from_slice(&[seed; 32]).unwrap()
}

/// COSE form of an ES256 public key: a map of five short entries.
fn cose_key(key: &SigningKey) -> Vec<u8> {
    let point = key.verifying_key().to_encoded_point(false);
    let mut cose = vec![0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, 0x58, 0x20];
    cose.extend_from_slice(point.x().unwrap());
    cose.extend_from_slice(&[0x22, 0x58, 0x20]);
    cose.extend_from_slice(point.y().unwrap());
    cose
}

/// An account whose passkey `signing_key(7)` signs for.
async fn owner_with_passkey(db: &PgPool) -> Uuid {
    let account = Uuid::now_v7();
    sqlx::query("INSERT INTO accounts (id, status, activated_at) VALUES ($1, 'active', NOW())")
        .bind(account)
        .execute(db)
        .await
        .unwrap();
    for (profile, is_primary) in [
        ("macro|older@example.com", false),
        ("macro|owner@example.com", true),
    ] {
        sqlx::query(
            "INSERT INTO account_user_links (account_id, user_profile_id, is_primary)
             VALUES ($1, $2, $3)",
        )
        .bind(account)
        .bind(profile)
        .bind(is_primary)
        .execute(db)
        .await
        .unwrap();
    }
    sqlx::query(
        "INSERT INTO webauthn_credentials (id, account_id, credential_id, public_key_cose, sign_count)
         VALUES ($1, $2, $3, $4, 1)",
    )
    .bind(Uuid::now_v7())
    .bind(account)
    .bind(CREDENTIAL_ID)
    .bind(cose_key(&signing_key(7)))
    .execute(db)
    .await
    .unwrap();
    account
}

/// What a browser sends after the person used the passkey.
fn answer(key: &SigningKey, challenge: &str, flags: u8, sign_count: u32) -> PasskeySignInRequest {
    let client_data = serde_json::json!({
        "type": "webauthn.get",
        "challenge": challenge,
        "origin": ORIGIN,
        "crossOrigin": false,
    })
    .to_string();
    let mut authenticator_data = Sha256::digest(RP_ID).to_vec();
    authenticator_data.push(flags);
    authenticator_data.extend_from_slice(&sign_count.to_be_bytes());

    let mut signed = authenticator_data.clone();
    signed.extend_from_slice(&Sha256::digest(&client_data));
    let signature: Signature = key.sign(&signed);
    PasskeySignInRequest {
        attempt_id: Uuid::now_v7(),
        credential_id: URL_SAFE_NO_PAD.encode(CREDENTIAL_ID),
        client_data_json: URL_SAFE_NO_PAD.encode(client_data),
        authenticator_data: URL_SAFE_NO_PAD.encode(authenticator_data),
        signature: URL_SAFE_NO_PAD.encode(signature.to_der().as_bytes()),
    }
}

async fn verify(
    db: &PgPool,
    challenge: &str,
    request: &PasskeySignInRequest,
) -> Result<PasskeyOwner, WebAuthnError> {
    verified_owner(db, &config(), challenge, request).await
}

#[sqlx::test(migrator = "rox_db_migrator::ROX_DB_MIGRATIONS")]
async fn a_passkey_alone_names_its_owner(db: PgPool) {
    let account = owner_with_passkey(&db).await;
    let challenge = generate_challenge_b64();
    let request = answer(&signing_key(7), &challenge, PRESENT_AND_VERIFIED, 2);

    let owner = verify(&db, &challenge, &request).await.unwrap();
    assert_eq!(owner.credential.account_id, account);
    assert_eq!(owner.email, EMAIL, "signs in as the primary profile");

    // The counter was stored, so the same answer cannot serve again.
    let replayed = verify(&db, &challenge, &request).await;
    assert!(matches!(
        replayed,
        Err(WebAuthnError::SignCountRegression { .. })
    ));
}

#[sqlx::test(migrator = "rox_db_migrator::ROX_DB_MIGRATIONS")]
async fn only_the_issued_challenge_and_the_right_key_pass(db: PgPool) {
    owner_with_passkey(&db).await;
    let challenge = generate_challenge_b64();
    let request = answer(&signing_key(7), &challenge, PRESENT_AND_VERIFIED, 2);

    let other_challenge = verify(&db, &generate_challenge_b64(), &request).await;
    assert!(matches!(
        other_challenge,
        Err(WebAuthnError::ChallengeMismatch)
    ));
    let forged = answer(&signing_key(42), &challenge, PRESENT_AND_VERIFIED, 2);
    let forged = verify(&db, &challenge, &forged).await;
    assert!(matches!(forged, Err(WebAuthnError::InvalidSignature)));
}

#[sqlx::test(migrator = "rox_db_migrator::ROX_DB_MIGRATIONS")]
async fn holding_the_device_is_not_enough(db: PgPool) {
    owner_with_passkey(&db).await;
    let challenge = generate_challenge_b64();
    let request = answer(&signing_key(7), &challenge, PRESENT, 2);

    let refused = verify(&db, &challenge, &request).await;
    assert!(matches!(
        refused,
        Err(WebAuthnError::UserVerificationRequired)
    ));
}

#[sqlx::test(migrator = "rox_db_migrator::ROX_DB_MIGRATIONS")]
async fn a_revoked_or_unknown_passkey_is_refused(db: PgPool) {
    let challenge = generate_challenge_b64();
    let request = answer(&signing_key(7), &challenge, PRESENT_AND_VERIFIED, 2);
    let unknown = verify(&db, &challenge, &request).await;
    assert!(matches!(unknown, Err(WebAuthnError::CredentialNotFound)));

    owner_with_passkey(&db).await;
    sqlx::query("UPDATE webauthn_credentials SET revoked_at = NOW()")
        .execute(&db)
        .await
        .unwrap();
    let revoked = verify(&db, &challenge, &request).await;
    assert!(matches!(revoked, Err(WebAuthnError::CredentialNotFound)));
}

async fn identity_providers(response: ResponseTemplate) -> MockServer {
    let server = MockServer::start().await;
    Mock::given(method("GET"))
        .and(path("/api/identity-provider/lookup"))
        .respond_with(response)
        .mount(&server)
        .await;
    server
}

/// An organization that closed an address must not find its passkey still open.
#[tokio::test]
async fn an_address_its_organization_manages_is_refused() {
    let managed = ResponseTemplate::new(200).set_body_json(serde_json::json!({
        "identityProvider": {
            "id": "fake-idp",
            "name": "fake-organization",
            "oauth2": {
                "authorization_endpoint": "https://idp.example.com/authorize",
                "token_endpoint": "https://idp.example.com/token",
            },
        },
    }));
    for (response, reason, status) in [
        (managed, "sso_required", StatusCode::FORBIDDEN),
        (
            ResponseTemplate::new(500),
            "upstream_unavailable",
            StatusCode::INTERNAL_SERVER_ERROR,
        ),
    ] {
        let server = identity_providers(response).await;
        let refused = refuse_managed_address(&fusionauth_fixture::client(&server), EMAIL)
            .await
            .unwrap_err();
        assert_eq!(refused.reason(), reason);
        assert_eq!(refused.into_response().status(), status);
    }

    let server = identity_providers(ResponseTemplate::new(404)).await;
    let open = refuse_managed_address(&fusionauth_fixture::client(&server), EMAIL).await;
    assert!(open.is_ok(), "{open:?}");
}
