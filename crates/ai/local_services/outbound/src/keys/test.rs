use local_services_core::secrets::Secrets;
use rsa::{
    pkcs1::DecodeRsaPrivateKey as _,
    pkcs8::{DecodePrivateKey as _, DecodePublicKey as _},
};

use super::*;

fn made() -> BTreeMap<String, String> {
    let secrets: Secrets = serde_json::from_str(
        r#"{
            "values": {
                "HEX": "hex", "BASE": "base64", "PAIR": "rsa-pair", "LINK": "rsa-pkcs1", "HOST": "ssh-host"
            },
            "identities": ["email-service", "calendar-service"]
        }"#,
    )
    .unwrap();
    let made = make(&secrets.missing(&Default::default())).unwrap();
    let names: std::collections::BTreeSet<String> = made.keys().cloned().collect();
    assert_eq!(names, secrets.variables());
    made
}

#[test]
fn every_kind_has_the_form_its_reader_expects() {
    let made = made();
    assert_eq!(made["HEX"].len(), 64);
    assert_eq!(BASE64_STANDARD.decode(&made["BASE"]).unwrap().len(), 32);

    let private = RsaPrivateKey::from_pkcs8_pem(&made["PAIR_PRIVATE"]).unwrap();
    let public = rsa::RsaPublicKey::from_public_key_pem(&made["PAIR_PUBLIC"]).unwrap();
    assert_eq!(private.to_public_key(), public);
    assert!(RsaPrivateKey::from_pkcs1_pem(&made["LINK"]).is_ok());

    let authority = &made["ROXD_RPC_AUTHORITY"];
    assert!(authority.starts_with("-----BEGIN CERTIFICATE-----"));
    assert_ne!(authority, &made["ROXD_RPC_EMAIL_SERVICE_CERTIFICATE"]);
    let key = KeyPair::from_pem(&made["ROXD_RPC_EMAIL_SERVICE_KEY"]);
    assert!(key.is_ok());
}

#[test]
fn a_host_key_holds_the_key_twice_and_is_padded() {
    let key = SigningKey::from_bytes(&[7; 32]);
    let text = host_key(&key, [1, 2, 3, 4]);
    let body: String = text.lines().filter(|line| !line.starts_with('-')).collect();
    let file = BASE64_STANDARD.decode(body).unwrap();
    assert!(file.starts_with(SSH_MAGIC));
    let public = key.verifying_key().to_bytes();
    let copies = file.windows(32).filter(|part| *part == public).count();
    // In the public part, in the private part, and as the pair's second half.
    assert_eq!(copies, 3);
    let words = SSH_MAGIC.len() + 8 + 8 + 4 + 4;
    let public_part = 4 + 11 + 4 + 32;
    assert_eq!((file.len() - words - 4 - public_part - 4) % SSH_BLOCK, 0);
}

#[test]
fn two_installations_share_nothing() {
    let missing = Missing {
        values: BTreeMap::from([("HEX".to_owned(), SecretKind::Hex)]),
        ..Missing::default()
    };
    assert_ne!(make(&missing).unwrap(), make(&missing).unwrap());
}
