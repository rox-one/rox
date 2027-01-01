use std::collections::HashMap;
use std::convert::Infallible;
use std::sync::Mutex;

use chrono::{DateTime, Utc};
use rox_kms::{KmsCiphertext, KmsKeyArn, SchemeVersion, SealedDirect};

use super::*;
use crate::models::{GitlabAccount, StoredGitlabConnection};

const GOOD_TOKEN: &str = "glpat-good-0123456789abc";
const BAD_TOKEN: &str = "glpat-bad-0123456789abcd";

#[derive(Default)]
struct MemoryRepo(Mutex<HashMap<String, StoredGitlabConnection>>);

impl GitlabConnectionsRepo for MemoryRepo {
    type Err = Infallible;

    async fn save(
        &self,
        user_id: &RoxUserIdStr<'_>,
        host: &GitlabHost,
        account: &GitlabAccount,
        token: &SealedDirect,
    ) -> Result<GitlabConnection, Infallible> {
        let connection = GitlabConnection {
            host: host.clone(),
            username: account.username.clone(),
            token_expires_on: account.token_expires_on,
            updated_at: DateTime::<Utc>::UNIX_EPOCH,
        };
        self.0.lock().unwrap().insert(
            user_id.as_ref().to_owned(),
            StoredGitlabConnection {
                connection: connection.clone(),
                token: token.clone(),
            },
        );
        Ok(connection)
    }

    async fn find(
        &self,
        user_id: &RoxUserIdStr<'_>,
    ) -> Result<Option<StoredGitlabConnection>, Infallible> {
        Ok(self.0.lock().unwrap().get(user_id.as_ref()).cloned())
    }

    async fn delete(&self, user_id: &RoxUserIdStr<'_>) -> Result<(), Infallible> {
        self.0.lock().unwrap().remove(user_id.as_ref());
        Ok(())
    }
}

struct PlainCipher;

impl GitlabTokenCipher for PlainCipher {
    type Err = Infallible;

    async fn seal(
        &self,
        _: &RoxUserIdStr<'_>,
        _: &GitlabHost,
        token: &GitlabToken,
    ) -> Result<SealedDirect, Infallible> {
        Ok(SealedDirect {
            ciphertext: KmsCiphertext::for_tests(token.expose().as_bytes().to_vec()),
            kms_key_id: KmsKeyArn::new("arn:aws:kms:us-east-1:123456789012:key/test".into())
                .unwrap(),
            version: SchemeVersion::new(1),
        })
    }

    async fn open(
        &self,
        _: &RoxUserIdStr<'_>,
        _: &GitlabHost,
        token: &SealedDirect,
    ) -> Result<GitlabToken, Infallible> {
        let text = std::str::from_utf8(token.ciphertext.as_bytes()).unwrap();
        Ok(GitlabToken::parse(text).unwrap())
    }
}

/// Accepts [`GOOD_TOKEN`] only, and reports the host it was asked at.
struct FakeGitlab;

impl GitlabApi for FakeGitlab {
    async fn account(
        &self,
        _: &GitlabHost,
        token: &GitlabToken,
    ) -> Result<GitlabAccount, GitlabError> {
        if token.expose() != GOOD_TOKEN {
            return Err(GitlabError::TokenRefused);
        }
        Ok(GitlabAccount {
            username: "person".to_owned(),
            token_expires_on: None,
        })
    }

    async fn merge_requests(
        &self,
        _: &GitlabHost,
        _: &GitlabToken,
    ) -> Result<GitlabMergeRequests, GitlabError> {
        Ok(GitlabMergeRequests {
            merge_requests: Vec::new(),
            has_more: false,
        })
    }

    async fn issues(
        &self,
        host: &GitlabHost,
        token: &GitlabToken,
    ) -> Result<GitlabIssues, GitlabError> {
        assert_eq!(host.as_str(), "https://git.example.org");
        assert_eq!(token.expose(), GOOD_TOKEN);
        Ok(GitlabIssues {
            issues: Vec::new(),
            has_more: true,
        })
    }
}

fn service() -> GitlabService<MemoryRepo, PlainCipher, FakeGitlab> {
    GitlabService::new(MemoryRepo::default(), PlainCipher, FakeGitlab)
}

fn user(email: &str) -> RoxUserIdStr<'static> {
    RoxUserIdStr::try_from(format!("macro|{email}")).unwrap()
}

#[tokio::test]
async fn a_refused_token_leaves_the_working_connection_alone() {
    let service = service();
    let person = user("person@example.com");
    service
        .connect(&person, "git.example.org", GOOD_TOKEN)
        .await
        .unwrap();

    let refused = service.connect(&person, "gitlab.com", BAD_TOKEN).await;

    assert!(matches!(refused, Err(GitlabError::TokenRefused)));
    let kept = service.connection(&person).await.unwrap().unwrap();
    assert_eq!(kept.host.as_str(), "https://git.example.org");
    // Read with the host and the token that were connected together.
    assert!(service.issues(&person).await.unwrap().has_more);
}

#[tokio::test]
async fn a_connection_is_its_owners_until_they_disconnect() {
    let service = service();
    let person = user("person@example.com");
    let other = user("other@example.com");
    service
        .connect(&person, "git.example.org", GOOD_TOKEN)
        .await
        .unwrap();

    assert!(service.connection(&other).await.unwrap().is_none());
    assert!(matches!(
        service.merge_requests(&other).await,
        Err(GitlabError::NotConnected)
    ));

    service.disconnect(&person).await.unwrap();
    service.disconnect(&person).await.unwrap();
    assert!(matches!(
        service.issues(&person).await,
        Err(GitlabError::NotConnected)
    ));
}
