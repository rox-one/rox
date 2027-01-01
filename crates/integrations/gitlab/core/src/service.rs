//! Connecting a GitLab account and reading the work in it.

#[cfg(test)]
mod test;

use rox_user_id::user_id::RoxUserIdStr;

use crate::models::{
    GitlabConnection, GitlabError, GitlabHost, GitlabIssues, GitlabMergeRequests, GitlabToken,
};
use crate::ports::{GitlabApi, GitlabConnectionsRepo, GitlabTokenCipher};

/// A person's own GitLab connection. Every call is about the person asking:
/// nobody reads through another person's token.
pub struct GitlabService<Repo, Cipher, Api> {
    repo: Repo,
    cipher: Cipher,
    api: Api,
}

impl<Repo, Cipher, Api> GitlabService<Repo, Cipher, Api> {
    /// Keep connections in `repo`, their tokens sealed by `cipher`, and read
    /// GitLab through `api`.
    pub fn new(repo: Repo, cipher: Cipher, api: Api) -> Self {
        Self { repo, cipher, api }
    }
}

fn internal(error: impl std::error::Error + Send + Sync + 'static) -> GitlabError {
    GitlabError::Internal(rootcause::Report::new(error).into_dynamic())
}

impl<Repo, Cipher, Api> GitlabService<Repo, Cipher, Api>
where
    Repo: GitlabConnectionsRepo,
    Cipher: GitlabTokenCipher,
    Api: GitlabApi,
{
    /// The person's connection, if they have one. Does not ask GitLab.
    pub async fn connection(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> Result<Option<GitlabConnection>, GitlabError> {
        let stored = self.repo.find(user_id).await.map_err(internal)?;
        Ok(stored.map(|stored| stored.connection))
    }

    /// Connect an account, or replace its token. Nothing is stored until
    /// GitLab accepts the token, so a mistyped one keeps the old connection.
    pub async fn connect(
        &self,
        user_id: &RoxUserIdStr<'_>,
        host: &str,
        token: &str,
    ) -> Result<GitlabConnection, GitlabError> {
        let host = GitlabHost::parse(host)?;
        let token = GitlabToken::parse(token)?;

        let account = self.api.account(&host, &token).await?;

        let sealed = self
            .cipher
            .seal(user_id, &host, &token)
            .await
            .map_err(internal)?;
        self.repo
            .save(user_id, &host, &account, &sealed)
            .await
            .map_err(internal)
    }

    /// Forget the connection. The token keeps working until its owner revokes
    /// it in GitLab.
    pub async fn disconnect(&self, user_id: &RoxUserIdStr<'_>) -> Result<(), GitlabError> {
        self.repo.delete(user_id).await.map_err(internal)
    }

    /// Open merge requests the person has a part in.
    pub async fn merge_requests(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> Result<GitlabMergeRequests, GitlabError> {
        let (host, token) = self.token(user_id).await?;
        self.api.merge_requests(&host, &token).await
    }

    /// Open issues assigned to the person.
    pub async fn issues(&self, user_id: &RoxUserIdStr<'_>) -> Result<GitlabIssues, GitlabError> {
        let (host, token) = self.token(user_id).await?;
        self.api.issues(&host, &token).await
    }

    async fn token(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> Result<(GitlabHost, GitlabToken), GitlabError> {
        let stored = self
            .repo
            .find(user_id)
            .await
            .map_err(internal)?
            .ok_or(GitlabError::NotConnected)?;
        let host = stored.connection.host;
        let token = self
            .cipher
            .open(user_id, &host, &stored.token)
            .await
            .map_err(internal)?;
        Ok((host, token))
    }
}
