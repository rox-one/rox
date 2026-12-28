//! Transcript lines that arrive after their session was archived.

use super::*;
use call_core::models::LateTranscriptCall;

/// How long after its session ended a line is still taken.
const LATE_LINE_WINDOW: chrono::TimeDelta = chrono::TimeDelta::minutes(10);

impl PgCallRepo {
    #[tracing::instrument(err, skip(self, segment), fields(segment.id = %segment.segment_id))]
    pub(super) async fn append_late_line(
        &self,
        room_name: &str,
        segment: &TranscriptSegmentRequest,
    ) -> Result<Option<LateTranscriptCall>, sqlx::Error> {
        let mut tx = self.pool.begin().await?;
        // A call's first session ran in a room named after the call id; its
        // later sessions are found by room name. The lock numbers concurrent
        // lines one after another.
        let first_session_call_id = Uuid::parse_str(room_name).ok();
        let record = sqlx::query!(
            r#"
            SELECT cr.id, cr.channel_id
            FROM call_records cr
            WHERE cr.id = COALESCE(
                    (SELECT s.call_record_id FROM call_record_sessions s WHERE s.room_name = $1),
                    $2
                  )
              AND (cr.room_name = $1 OR EXISTS (
                    SELECT 1 FROM call_record_sessions s
                    WHERE s.room_name = $1 AND s.call_record_id = cr.id
                  ))
              AND cr.recording_enabled
              AND cr.ended_at > now() - $3::interval
            FOR UPDATE
            "#,
            room_name,
            first_session_call_id,
            sqlx::postgres::types::PgInterval::try_from(LATE_LINE_WINDOW)
                .map_err(sqlx::Error::Encode)?,
        )
        .fetch_optional(tx.as_mut())
        .await?;
        let Some(record) = record else {
            return Ok(None);
        };

        // Nothing said while the owner had the recording stopped is kept. An
        // archive closes the last part itself, so that end counts only when
        // the owner stopped it.
        let ended_at = segment.ended_at.unwrap_or_else(Utc::now);
        let stored = sqlx::query_scalar!(
            r#"
            INSERT INTO call_record_transcripts (call_record_id, segment_id, speaker_id, diarized_speaker_id, content, started_at, ended_at, sequence_num)
            SELECT cr.id, $2, $3, $4, $5, $6, $7, (
                SELECT COALESCE(MAX(sequence_num), 0) + 1
                FROM call_record_transcripts
                WHERE call_record_id = cr.id
            )
            FROM call_records cr
            WHERE cr.id = $1
              AND NOT EXISTS (
                SELECT 1 FROM call_record_transcripts
                WHERE call_record_id = cr.id AND segment_id = $2
              )
              AND CASE
                WHEN EXISTS (SELECT 1 FROM call_recording_parts WHERE call_id = cr.id) THEN EXISTS (
                    SELECT 1 FROM call_recording_parts part
                    WHERE part.call_id = cr.id
                      AND part.started_at <= $6
                      AND (
                        $8 <= part.stopped_at
                        OR part.stopped_at IS NULL
                        OR (
                            cr.recording_stopped_at IS NULL
                            AND NOT EXISTS (
                                SELECT 1 FROM call_recording_parts later
                                WHERE later.call_id = cr.id AND later.part_index > part.part_index
                            )
                        )
                      )
                )
                ELSE cr.recording_stopped_at IS NULL OR $8 <= cr.recording_stopped_at
              END
            RETURNING id
            "#,
            record.id,
            segment.segment_id,
            segment.speaker_id,
            segment.diarized_speaker_id,
            segment.content,
            segment.started_at,
            segment.ended_at,
            ended_at,
        )
        .fetch_optional(tx.as_mut())
        .await?;
        tx.commit().await?;

        Ok(stored.map(|_| LateTranscriptCall {
            call_id: record.id,
            in_channel: record.channel_id.is_some(),
        }))
    }
}

#[cfg(test)]
mod test;
