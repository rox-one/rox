use rox_db_migrator::ROX_DB_MIGRATIONS;
use rox_user_id::cowlike::CowLike;
use rox_user_id::user_id::RoxUserIdStr;

use super::*;

fn claim(user_id: &'static str) -> Claim {
    Claim {
        user_id: RoxUserIdStr::parse_from_str(user_id)
            .expect("valid user id")
            .into_owned(),
        lease_until: Utc::now(),
        due_at: Utc::now(),
        sources: Vec::new(),
        time_zone: "Europe/Moscow".to_string(),
        language: "en".to_string(),
        failed_reads: 0,
    }
}

/// What the first person's `source` holds for 2027-01-05, as (text, detail).
async fn found(pool: &PgPool, source: Source) -> sqlx::Result<Vec<(String, String)>> {
    let day = |text: &str| text.parse::<DateTime<Utc>>().expect("valid time");
    let traces = PgTraces::new(pool.clone())
        .traces(
            &claim("macro|first@test.com"),
            source,
            day("2027-01-05T00:00:00Z"),
            day("2027-01-06T00:00:00Z"),
        )
        .await?;
    assert!(traces.iter().all(|trace| trace.source == source));

    Ok(traces
        .into_iter()
        .map(|trace| (trace.text, trace.detail))
        .collect())
}

fn pairs(expected: &[(&str, &str)]) -> Vec<(String, String)> {
    expected
        .iter()
        .map(|(text, detail)| ((*text).to_string(), (*detail).to_string()))
        .collect()
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(
        path = "../../fixtures",
        scripts("person_profile_people", "person_profile_traces")
    )
)]
async fn each_source_gives_only_what_the_person_did(pool: PgPool) -> sqlx::Result<()> {
    assert_eq!(
        found(&pool, Source::Tasks).await?,
        pairs(&[
            (
                "09:12–18:40",
                "first and last action in the app that day; 8 actions"
            ),
            ("Draw the page", "commented, created; 2 actions"),
            ("Draw the page", "logged 95 minutes on a task"),
        ])
    );
    assert_eq!(
        found(&pool, Source::Documents).await?,
        pairs(&[("Launch plan", "edited; 1 actions")])
    );
    assert_eq!(
        found(&pool, Source::Calendar).await?,
        pairs(&[("Planning", "recurring event of 30 minutes")])
    );
    assert_eq!(
        found(&pool, Source::Agents).await?,
        pairs(&[
            ("Fix the build", "gave an agent this work"),
            ("Names for a bicycle", "asked the assistant about this"),
        ])
    );
    assert_eq!(
        found(&pool, Source::Github).await?,
        pairs(&[("acme/app: Faster start", "wrote a pull request; now merged")])
    );
    let mut messages = found(&pool, Source::Chats).await?;
    messages.sort();
    assert_eq!(
        messages,
        pairs(&[
            ("call me after six", "wrote in a direct message"),
            ("the circle is ready", "wrote in the channel design"),
        ])
    );
    assert_eq!(found(&pool, Source::Mail).await?, Vec::new());

    Ok(())
}
