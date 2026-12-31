-- Uploaded files that a deleted message, or an edit that took an attachment
-- away, no longer shows. The static file service doesn't know what uses a file,
-- so the `message-files` job of `data_cleanup` looks for other uses first, then
-- erases the file and its row here. That job is the only reader and empties the
-- table, so it needs no index beyond the key.
CREATE TABLE comms_removed_files (
    file_id UUID NOT NULL,
    -- Who sent the message. Only a file they uploaded may be erased.
    user_id TEXT NOT NULL,
    -- When a message first showed the file.
    attached_at TIMESTAMPTZ NOT NULL,
    -- When the job may look at the file: a day after it was let go of, and
    -- later again if it was still in use.
    check_at TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (file_id, user_id)
);
