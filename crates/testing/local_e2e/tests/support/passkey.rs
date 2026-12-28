//! A passkey made in software, enough to finish a sign-up: ES256, no attestation.

use base64::{Engine as _, engine::general_purpose::URL_SAFE_NO_PAD};
use p256::{ecdsa::SigningKey, elliptic_curve::sec1::ToEncodedPoint};
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use uuid::Uuid;

/// The passkey's private key. Every made-up account uses the same one: it guards nothing.
const PRIVATE_KEY: [u8; 32] = [7; 32];
/// Authenticator data flags: user present, user verified, credential data attached.
const FLAGS: u8 = 0x45;
const SIGN_COUNT_LEN: usize = 4;
const AAGUID_LEN: usize = 16;

/// The body `POST /login/passwordless/passkey` takes for a new passkey that answers
/// `challenge` (the reply of `/login/passwordless/passkey/challenge`).
pub fn registration(email: &str, origin: &str, challenge: &Value) -> anyhow::Result<Value> {
    let credential_id = Uuid::now_v7().into_bytes();
    let point = SigningKey::from_slice(&PRIVATE_KEY)?
        .verifying_key()
        .as_affine()
        .to_encoded_point(false);
    let coordinate = |bytes: Option<&p256::FieldBytes>| bytes.map(|bytes| bytes.to_vec());
    let (Some(x), Some(y)) = (coordinate(point.x()), coordinate(point.y())) else {
        anyhow::bail!("the passkey's public key has no coordinates");
    };

    let rp_id = challenge["rp_id"].as_str().unwrap_or_default();
    let mut authenticator_data = Sha256::digest(rp_id.as_bytes()).to_vec();
    authenticator_data.push(FLAGS);
    authenticator_data.extend([0; SIGN_COUNT_LEN + AAGUID_LEN]);
    authenticator_data.extend(u16::try_from(credential_id.len())?.to_be_bytes());
    authenticator_data.extend(credential_id);
    authenticator_data.extend(cose_key(&x, &y));

    let client_data = json!({
        "type": "webauthn.create",
        "challenge": challenge["challenge"],
        "origin": origin,
        "crossOrigin": false,
    });
    Ok(json!({
        "email": email,
        "credential_id": URL_SAFE_NO_PAD.encode(credential_id),
        "client_data_json": URL_SAFE_NO_PAD.encode(client_data.to_string()),
        "attestation_object": URL_SAFE_NO_PAD.encode(attestation(&authenticator_data)?),
        "attempt_id": challenge["attempt_id"],
    }))
}

/// CBOR `{1: 2, 3: -7, -1: 1, -2: x, -3: y}`: an ES256 key on P-256, as COSE writes it.
fn cose_key(x: &[u8], y: &[u8]) -> Vec<u8> {
    const COORDINATE: [u8; 2] = [0x58, 32];
    let mut key = vec![0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21];
    key.extend(COORDINATE);
    key.extend(x);
    key.push(0x22);
    key.extend(COORDINATE);
    key.extend(y);
    key
}

/// CBOR `{"fmt": "none", "attStmt": {}, "authData": authenticator_data}`.
fn attestation(authenticator_data: &[u8]) -> anyhow::Result<Vec<u8>> {
    let mut object = vec![0xa3];
    object.extend(b"\x63fmt\x64none\x67attStmt\xa0\x68authData\x58");
    object.push(u8::try_from(authenticator_data.len())?);
    object.extend(authenticator_data);
    Ok(object)
}
