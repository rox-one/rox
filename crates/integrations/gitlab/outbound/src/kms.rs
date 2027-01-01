#[cfg(test)]
mod test;

use gitlab_core::models::{GitlabHost, GitlabToken};
use gitlab_core::ports::GitlabTokenCipher;
use rox_kms::{
    CipherError, ContextKey, DirectCipher, EncryptionContext, Kms, KmsKeyId, Plaintext, Purpose,
    SchemeVersion, SealedDirect,
};
use rox_user_id::user_id::RoxUserIdStr;

const GITLAB_ACCESS_TOKEN: Purpose = Purpose::new("gitlab-access-token");
const VERSION: SchemeVersion = SchemeVersion::new(1);
const USER_ID: ContextKey = ContextKey::new("user-id");
const HOST: ContextKey = ContextKey::new("host");

/// Direct `kms:Encrypt`: a token is far below KMS's 4 KB limit.
///
/// The context binds the owner and the host, so KMS refuses a row moved to
/// another person, or one whose host was changed to collect the token.
pub struct KmsGitlabTokenCipher<K> {
    cipher: DirectCipher<K>,
}

impl<K> KmsGitlabTokenCipher<K> {
    /// Encrypts under `key`; decrypts with the key each row recorded.
    pub fn new(kms: K, key: KmsKeyId) -> Self {
        Self {
            cipher: DirectCipher::writer(kms, key),
        }
    }
}

/// Why a token could not be sealed or opened.
#[derive(Debug, thiserror::Error)]
pub enum GitlabTokenCipherError {
    /// KMS failed, or refused a row that is not this person's or this host's.
    #[error("gitlab token cipher failed")]
    Cipher(#[from] CipherError),
    /// The owner or the host cannot be part of an encryption context.
    #[error("gitlab token owner is malformed")]
    MalformedContext,
    /// The decrypted bytes are not a token.
    #[error("gitlab token plaintext is malformed")]
    MalformedPlaintext,
}

/// The one place a token's context is built.
fn context(
    user_id: &RoxUserIdStr<'_>,
    host: &GitlabHost,
) -> Result<EncryptionContext, GitlabTokenCipherError> {
    EncryptionContext::new(
        GITLAB_ACCESS_TOKEN,
        VERSION,
        &[(USER_ID, user_id.as_ref()), (HOST, host.as_str())],
    )
    .map_err(|_| GitlabTokenCipherError::MalformedContext)
}

impl<K: Kms + 'static> GitlabTokenCipher for KmsGitlabTokenCipher<K> {
    type Err = GitlabTokenCipherError;

    async fn seal(
        &self,
        user_id: &RoxUserIdStr<'_>,
        host: &GitlabHost,
        token: &GitlabToken,
    ) -> Result<SealedDirect, Self::Err> {
        let plaintext = Plaintext::new(token.expose().as_bytes().to_vec());
        Ok(self
            .cipher
            .seal(&context(user_id, host)?, &plaintext)
            .await?)
    }

    async fn open(
        &self,
        user_id: &RoxUserIdStr<'_>,
        host: &GitlabHost,
        token: &SealedDirect,
    ) -> Result<GitlabToken, Self::Err> {
        let plaintext = self
            .cipher
            .open(&context(user_id, host)?, token)
            .await?
            .into_secret_string()
            .map_err(|_| GitlabTokenCipherError::MalformedPlaintext)?;
        GitlabToken::parse(plaintext.expose())
            .map_err(|_| GitlabTokenCipherError::MalformedPlaintext)
    }
}
