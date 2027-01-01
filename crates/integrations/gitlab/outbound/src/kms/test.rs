use std::collections::HashMap;
use std::sync::Arc;

use rox_kms::FakeKms;

use super::*;

const CMK: &str = "arn:aws:kms:us-east-1:123456789012:key/test";
const TOKEN: &str = "glpat-0123456789abcdefghij";

/// Stored rows open only while this map stays byte for byte the same.
#[tokio::test]
async fn a_token_opens_only_for_its_owner_and_host() {
    let kms = Arc::new(FakeKms::new());
    let cipher = KmsGitlabTokenCipher::new(kms.clone(), CMK.parse().unwrap());
    let owner = RoxUserIdStr::try_from("macro|person@example.com".to_owned()).unwrap();
    let other = RoxUserIdStr::try_from("macro|other@example.com".to_owned()).unwrap();
    let host = GitlabHost::parse("gitlab.com").unwrap();
    let elsewhere = GitlabHost::parse("git.example.org").unwrap();

    let sealed = cipher
        .seal(&owner, &host, &GitlabToken::parse(TOKEN).unwrap())
        .await
        .unwrap();

    let opened = cipher.open(&owner, &host, &sealed).await.unwrap();
    assert_eq!(opened.expose(), TOKEN);
    assert_eq!(
        kms.calls()[0].encryption_context,
        HashMap::from([
            ("macro:purpose".to_owned(), "gitlab-access-token".to_owned()),
            ("macro:encryption-version".to_owned(), "1".to_owned()),
            (
                "macro:user-id".to_owned(),
                "macro|person@example.com".to_owned()
            ),
            ("macro:host".to_owned(), "https://gitlab.com".to_owned()),
        ])
    );
    for (user, at) in [(&other, &host), (&owner, &elsewhere)] {
        assert!(matches!(
            cipher.open(user, at, &sealed).await,
            Err(GitlabTokenCipherError::Cipher(_))
        ));
    }
}
