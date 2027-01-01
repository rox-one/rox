//! What the GitLab service needs from storage, encryption and GitLab itself.

use rox_kms::SealedDirect;
use rox_user_id::user_id::RoxUserIdStr;

use crate::models::{
    GitlabAccount, GitlabConnection, GitlabError, GitlabHost, GitlabIssues, GitlabMergeRequests,
    GitlabToken, StoredGitlabConnection,
};

/// Where connections are stored, one per person. Never decrypts.
pub trait GitlabConnectionsRepo: Send + Sync + 'static {
    /// Why storage failed.
    type Err: std::error::Error + Send + Sync + 'static;

    /// Save the person's connection, replacing the one they had.
    fn save(
        &self,
        user_id: &RoxUserIdStr<'_>,
        host: &GitlabHost,
        account: &GitlabAccount,
        token: &SealedDirect,
    ) -> impl Future<Output = Result<GitlabConnection, Self::Err>> + Send;

    /// The person's connection, if they have one.
    fn find(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> impl Future<Output = Result<Option<StoredGitlabConnection>, Self::Err>> + Send;

    /// Forget the person's connection. Nothing to forget is not an error.
    fn delete(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> impl Future<Output = Result<(), Self::Err>> + Send;
}

/// Seals a token so that it opens only for its owner and its GitLab.
pub trait GitlabTokenCipher: Send + Sync + 'static {
    /// Why encryption failed.
    type Err: std::error::Error + Send + Sync + 'static;

    /// Encrypt the person's token for `host`.
    fn seal(
        &self,
        user_id: &RoxUserIdStr<'_>,
        host: &GitlabHost,
        token: &GitlabToken,
    ) -> impl Future<Output = Result<SealedDirect, Self::Err>> + Send;

    /// Decrypt the person's token for `host`.
    fn open(
        &self,
        user_id: &RoxUserIdStr<'_>,
        host: &GitlabHost,
        token: &SealedDirect,
    ) -> impl Future<Output = Result<GitlabToken, Self::Err>> + Send;
}

/// GitLab's API, read as the token's owner.
pub trait GitlabApi: Send + Sync + 'static {
    /// The token's account, once GitLab accepts that it may read projects.
    fn account(
        &self,
        host: &GitlabHost,
        token: &GitlabToken,
    ) -> impl Future<Output = Result<GitlabAccount, GitlabError>> + Send;

    /// Open merge requests the account wrote, is assigned to or reviews.
    fn merge_requests(
        &self,
        host: &GitlabHost,
        token: &GitlabToken,
    ) -> impl Future<Output = Result<GitlabMergeRequests, GitlabError>> + Send;

    /// Open issues assigned to the account.
    fn issues(
        &self,
        host: &GitlabHost,
        token: &GitlabToken,
    ) -> impl Future<Output = Result<GitlabIssues, GitlabError>> + Send;
}
