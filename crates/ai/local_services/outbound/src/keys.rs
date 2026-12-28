//! Making an installation's own secrets.

use std::collections::BTreeMap;

use base64::{Engine as _, prelude::BASE64_STANDARD};
use ed25519_dalek::SigningKey;
use local_services_core::secrets::{
    AUTHORITY_VARIABLE, Missing, SecretKind, certificate_key_variable, certificate_variable,
    private_variable, public_variable,
};
use rcgen::{
    BasicConstraints, CertificateParams, DnType, ExtendedKeyUsagePurpose, IsCa, Issuer, KeyPair,
    KeyUsagePurpose, SanType, date_time_ymd,
};
use rsa::{
    RsaPrivateKey,
    pkcs1::EncodeRsaPrivateKey as _,
    pkcs8::{EncodePrivateKey as _, EncodePublicKey as _, LineEnding},
    rand_core::{OsRng, RngCore as _},
};

#[cfg(test)]
mod test;

const RSA_BITS: usize = 2048;
/// The name of the authority in the services' certificates.
const AUTHORITY: &str = "RoxD local services";
/// Services refuse a certificate whose name does not start like this.
const IDENTITY_PREFIX: &str = "spiffe://rox.one/local/";
/// The key format of a host key: its magic word and its algorithm.
const SSH_MAGIC: &[u8] = b"openssh-key-v1\0";
const SSH_ALGORITHM: &[u8] = b"ssh-ed25519";
/// Unencrypted private keys are padded to this many bytes.
const SSH_BLOCK: usize = 8;

/// A secret that could not be made.
#[derive(Debug, thiserror::Error)]
pub enum KeyError {
    /// The computer gave no random bytes.
    #[error("the computer gives no random numbers")]
    Random(#[source] rsa::rand_core::Error),
    /// An RSA key.
    #[error("an RSA key cannot be made")]
    Rsa(#[source] rsa::Error),
    /// An RSA key could not be written down.
    #[error("an RSA key cannot be written as PKCS#8")]
    Pkcs8(#[source] rsa::pkcs8::Error),
    /// An RSA key could not be written down.
    #[error("an RSA key cannot be written as PKCS#1")]
    Pkcs1(#[source] rsa::pkcs1::Error),
    /// An RSA public key could not be written down.
    #[error("an RSA public key cannot be written")]
    PublicKey(#[source] rsa::pkcs8::spki::Error),
    /// A certificate.
    #[error("a certificate cannot be issued")]
    Certificate(#[from] rcgen::Error),
}

fn random<const N: usize>() -> Result<[u8; N], KeyError> {
    let mut bytes = [0; N];
    OsRng.try_fill_bytes(&mut bytes).map_err(KeyError::Random)?;
    Ok(bytes)
}

fn hex(bytes: &[u8]) -> String {
    use std::fmt::Write as _;
    bytes.iter().fold(String::new(), |mut text, byte| {
        let _ = write!(text, "{byte:02x}");
        text
    })
}

fn rsa() -> Result<RsaPrivateKey, KeyError> {
    RsaPrivateKey::new(&mut OsRng, RSA_BITS).map_err(KeyError::Rsa)
}

/// Every missing variable with a new value.
pub fn make(missing: &Missing) -> Result<BTreeMap<String, String>, KeyError> {
    let mut made = BTreeMap::new();
    for (name, kind) in &missing.values {
        match kind {
            SecretKind::Hex => {
                made.insert(name.clone(), hex(&random::<32>()?));
            }
            SecretKind::Base64 => {
                made.insert(name.clone(), BASE64_STANDARD.encode(random::<32>()?));
            }
            SecretKind::RsaPair => {
                let key = rsa()?;
                let public = key
                    .to_public_key()
                    .to_public_key_pem(LineEnding::LF)
                    .map_err(KeyError::PublicKey)?;
                let private = key.to_pkcs8_pem(LineEnding::LF).map_err(KeyError::Pkcs8)?;
                made.insert(private_variable(name), private.to_string());
                made.insert(public_variable(name), public);
            }
            SecretKind::RsaPkcs1 => {
                let key = rsa()?
                    .to_pkcs1_pem(LineEnding::LF)
                    .map_err(KeyError::Pkcs1)?;
                made.insert(name.clone(), key.to_string());
            }
            SecretKind::SshHost => {
                let key = SigningKey::from_bytes(&random::<32>()?);
                made.insert(name.clone(), host_key(&key, random::<4>()?));
            }
        }
    }
    if !missing.identities.is_empty() {
        made.extend(certificates(missing.identities.iter())?);
    }
    Ok(made)
}

/// Certificates for services that call each other, from one new authority whose
/// key is dropped here: nobody can issue another one later.
fn certificates<'a>(
    identities: impl Iterator<Item = &'a String>,
) -> Result<BTreeMap<String, String>, KeyError> {
    // Nobody renews certificates on a person's computer.
    let term = |params: &mut CertificateParams| {
        params.not_before = date_time_ymd(2025, 1, 1);
        params.not_after = date_time_ymd(2125, 1, 1);
    };
    let mut params = CertificateParams::default();
    term(&mut params);
    params
        .distinguished_name
        .push(DnType::CommonName, AUTHORITY);
    params.is_ca = IsCa::Ca(BasicConstraints::Constrained(0));
    params.key_usages = vec![KeyUsagePurpose::KeyCertSign];
    let authority_key = KeyPair::generate()?;
    let authority = params.self_signed(&authority_key)?;
    let issuer = Issuer::new(params, authority_key);

    let mut made = BTreeMap::from([(AUTHORITY_VARIABLE.to_owned(), authority.pem())]);
    for identity in identities {
        let mut params = CertificateParams::default();
        term(&mut params);
        params
            .distinguished_name
            .push(DnType::CommonName, identity.as_str());
        let uri = format!("{IDENTITY_PREFIX}{identity}").try_into()?;
        params.subject_alt_names = vec![SanType::URI(uri)];
        params.is_ca = IsCa::ExplicitNoCa;
        params.key_usages = vec![KeyUsagePurpose::DigitalSignature];
        params.extended_key_usages = vec![
            ExtendedKeyUsagePurpose::ServerAuth,
            ExtendedKeyUsagePurpose::ClientAuth,
        ];
        let key = KeyPair::generate()?;
        let certificate = params.signed_by(&key, &issuer)?;
        made.insert(certificate_variable(identity), certificate.pem());
        made.insert(certificate_key_variable(identity), key.serialize_pem());
    }
    Ok(made)
}

fn ssh_string(into: &mut Vec<u8>, bytes: &[u8]) {
    let length = u32::try_from(bytes.len()).unwrap_or(u32::MAX);
    into.extend(length.to_be_bytes());
    into.extend(bytes);
}

/// An unencrypted key as `ssh-keygen` writes it (OpenSSH's `PROTOCOL.key`).
fn host_key(key: &SigningKey, check: [u8; 4]) -> String {
    let public = key.verifying_key().to_bytes();
    let mut public_part = Vec::new();
    ssh_string(&mut public_part, SSH_ALGORITHM);
    ssh_string(&mut public_part, &public);

    let mut private_part = [check, check].concat();
    private_part.extend(&public_part);
    ssh_string(&mut private_part, &key.to_keypair_bytes());
    ssh_string(&mut private_part, AUTHORITY.as_bytes());
    let padding = (1u8..).take(private_part.len().wrapping_neg() % SSH_BLOCK);
    private_part.extend(padding);

    let mut file = SSH_MAGIC.to_vec();
    ssh_string(&mut file, b"none");
    ssh_string(&mut file, b"none");
    ssh_string(&mut file, b"");
    file.extend(1u32.to_be_bytes());
    ssh_string(&mut file, &public_part);
    ssh_string(&mut file, &private_part);
    format!(
        "-----BEGIN OPENSSH PRIVATE KEY-----\n{}\n-----END OPENSSH PRIVATE KEY-----\n",
        lines(&BASE64_STANDARD.encode(file))
    )
}

fn lines(text: &str) -> String {
    const WIDTH: usize = 70;
    let characters: Vec<char> = text.chars().collect();
    let lines: Vec<String> = characters
        .chunks(WIDTH)
        .map(|line| line.iter().collect())
        .collect();
    lines.join("\n")
}
