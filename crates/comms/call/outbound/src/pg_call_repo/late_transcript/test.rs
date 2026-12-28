use super::*;
use chrono::TimeDelta;
use rox_db_migrator::ROX_DB_MIGRATIONS;
use sqlx::{Pool, Postgres};

use super::super::test::{CALL1, USER_A, repo};

fn line(segment_id: &str, said_from: DateTime<Utc>) -> TranscriptSegmentRequest {
    TranscriptSegmentRequest {
        segment_id: segment_id.to_string(),
        speaker_id: USER_A.to_string(),
        diarized_speaker_id: None,
        content: segment_id.to_string(),
        started_at: said_from,
        ended_at: Some(said_from + TimeDelta::seconds(1)),
        is_final: true,
        stream_started_at: None,
        embedding: None,
    }
}

async fn record_lines(pool: &Pool<Postgres>) -> sqlx::Result<Vec<(Option<String>, i32)>> {
    Ok(sqlx::query!(
        "SELECT segment_id, sequence_num FROM call_record_transcripts WHERE call_record_id = $1 ORDER BY sequence_num",
        CALL1
    )
    .fetch_all(pool)
    .await?
    .into_iter()
    .map(|row| (row.segment_id, row.sequence_num))
    .collect())
}

/// End the fixture's live call with an empty transcript.
async fn end_call(pool: &Pool<Postgres>, repo: &PgCallRepo) -> anyhow::Result<String> {
    sqlx::query!("DELETE FROM call_transcripts WHERE call_id = $1", CALL1)
        .execute(pool)
        .await?;
    let room = CALL1.to_string();
    sqlx::query!(
        "UPDATE calls SET room_name = $2, created_at = now() - interval '5 minutes' WHERE id = $1",
        CALL1,
        room
    )
    .execute(pool)
    .await?;
    repo.archive_call(&CALL1, &room).await?;
    Ok(room)
}

#[sqlx::test(
    fixtures(path = "../../../../fixtures", scripts("call_repo")),
    migrator = "ROX_DB_MIGRATIONS"
)]
async fn the_last_words_join_the_record_once(pool: Pool<Postgres>) -> anyhow::Result<()> {
    let repo = repo(pool.clone());
    let room = end_call(&pool, &repo).await?;
    let now = Utc::now();

    let first = line("first", now - TimeDelta::seconds(1));
    let added = repo.append_ended_session_transcript(&room, &first).await?;
    assert_eq!(added.map(|call| call.call_id), Some(CALL1));
    let again = repo.append_ended_session_transcript(&room, &first).await?;
    assert_eq!(again, None);
    repo.append_ended_session_transcript(&room, &line("second", now))
        .await?;

    assert_eq!(
        record_lines(&pool).await?,
        [(Some("first".into()), 1), (Some("second".into()), 2)]
    );
    Ok(())
}

#[sqlx::test(
    fixtures(path = "../../../../fixtures", scripts("call_repo")),
    migrator = "ROX_DB_MIGRATIONS"
)]
async fn what_the_owner_did_not_record_stays_out(pool: Pool<Postgres>) -> anyhow::Result<()> {
    let repo = repo(pool.clone());
    let now = Utc::now();
    repo.mark_recording_stopped(&CALL1).await?;
    let room = end_call(&pool, &repo).await?;

    let after_stop = line("after-stop", now + TimeDelta::seconds(5));
    let added = repo
        .append_ended_session_transcript(&room, &after_stop)
        .await?;
    assert_eq!(added, None);

    sqlx::query!(
        "UPDATE call_records SET recording_enabled = FALSE WHERE id = $1",
        CALL1
    )
    .execute(&pool)
    .await?;
    let before_stop = line("before-stop", now - TimeDelta::seconds(5));
    let added = repo
        .append_ended_session_transcript(&room, &before_stop)
        .await?;
    assert_eq!(added, None);
    assert!(record_lines(&pool).await?.is_empty());
    Ok(())
}

#[sqlx::test(
    fixtures(path = "../../../../fixtures", scripts("call_repo")),
    migrator = "ROX_DB_MIGRATIONS"
)]
async fn a_long_ended_or_unknown_session_takes_no_line(pool: Pool<Postgres>) -> anyhow::Result<()> {
    let repo = repo(pool.clone());
    let room = end_call(&pool, &repo).await?;
    let now = Utc::now();

    let unknown = Uuid::now_v7().to_string();
    let added = repo
        .append_ended_session_transcript(&unknown, &line("unknown", now))
        .await?;
    assert_eq!(added, None);

    sqlx::query!(
        "UPDATE call_records SET ended_at = now() - interval '1 hour' WHERE id = $1",
        CALL1
    )
    .execute(&pool)
    .await?;
    let added = repo
        .append_ended_session_transcript(&room, &line("stale", now))
        .await?;
    assert_eq!(added, None);
    Ok(())
}
