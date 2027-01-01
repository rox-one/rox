use chrono::NaiveDate;
use rox_db_migrator::ROX_DB_MIGRATIONS;
use sqlx::{Pool, Postgres};

use super::*;

const PERSON: &str = "macro|person@example.com";
const OTHER: &str = "macro|other@example.com";

fn user(id: &str) -> RoxUserIdStr<'static> {
    RoxUserIdStr::try_from(id.to_owned()).unwrap()
}

fn sealed(seed: u8) -> SealedDirect {
    SealedDirect {
        ciphertext: KmsCiphertext::for_tests(vec![seed, 0, 255]),
        kms_key_id: KmsKeyArn::new(format!("arn:aws:kms:us-east-1:123456789012:key/{seed}"))
            .unwrap(),
        version: SchemeVersion::new(1),
    }
}

fn account(username: &str, token_expires_on: Option<NaiveDate>) -> GitlabAccount {
    GitlabAccount {
        username: username.to_owned(),
        token_expires_on,
    }
}

async fn insert_user(pool: &Pool<Postgres>, id: &str) {
    sqlx::query!(
        r#"
        WITH new_rox_user AS (
            INSERT INTO rox_user (id, username, email, stripe_customer_id)
            VALUES (gen_random_uuid(), $1, $1, $1)
            RETURNING id
        )
        INSERT INTO "User" ("id", "email", "rox_user_id")
        SELECT $1, $1, new_rox_user.id FROM new_rox_user
        "#,
        id,
    )
    .execute(pool)
    .await
    .unwrap();
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn connecting_again_replaces_the_whole_connection(pool: Pool<Postgres>) {
    insert_user(&pool, PERSON).await;
    insert_user(&pool, OTHER).await;
    let repo = PgGitlabConnections::new(pool);
    let gitlab = GitlabHost::parse("gitlab.com").unwrap();
    let company = GitlabHost::parse("git.example.org").unwrap();
    let last_day = NaiveDate::from_ymd_opt(2027, 12, 31);

    repo.save(&user(PERSON), &gitlab, &account("first", last_day), &sealed(1))
        .await
        .unwrap();
    let saved = repo
        .save(&user(PERSON), &company, &account("second", None), &sealed(2))
        .await
        .unwrap();

    let found = repo.find(&user(PERSON)).await.unwrap().unwrap();
    assert_eq!(found.connection, saved);
    assert_eq!(found.connection.host, company);
    assert_eq!(found.connection.username, "second");
    assert_eq!(found.connection.token_expires_on, None);
    assert_eq!(found.token, sealed(2));
    assert_eq!(repo.find(&user(OTHER)).await.unwrap(), None);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn disconnecting_removes_only_ones_own_row(pool: Pool<Postgres>) {
    insert_user(&pool, PERSON).await;
    insert_user(&pool, OTHER).await;
    let repo = PgGitlabConnections::new(pool);
    let host = GitlabHost::parse("gitlab.com").unwrap();
    for id in [PERSON, OTHER] {
        repo.save(&user(id), &host, &account("name", None), &sealed(1))
            .await
            .unwrap();
    }

    repo.delete(&user(PERSON)).await.unwrap();

    assert_eq!(repo.find(&user(PERSON)).await.unwrap(), None);
    assert!(repo.find(&user(OTHER)).await.unwrap().is_some());
}
