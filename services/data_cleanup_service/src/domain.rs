//! What a clean-up run is: its jobs, its bounds, and what each job reports.

use std::time::Instant;

use chrono::{DateTime, TimeDelta, Utc};
use clap::ValueEnum;
use serde::Serialize;

/// How long trash is kept before it may be erased.
pub const TRASH_RETENTION: TimeDelta = TimeDelta::days(30);

/// How long an unfinished sign-in or mailbox link is kept.
pub const LINK_ATTEMPT_RETENTION: TimeDelta = TimeDelta::hours(24);

/// How long a stored picture nothing uses is kept. An email or contact is
/// stored only after it was handed the file, and may be retried for hours.
pub const UNUSED_PICTURE_GRACE: TimeDelta = TimeDelta::days(1);

/// One kind of data the program clears.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord, ValueEnum, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Job {
    /// AI chats in trash for over 30 days.
    Chats,
    /// Documents in trash for over 30 days; the storage service erases them.
    Documents,
    /// Folders and projects in trash for over 30 days.
    Projects,
    /// CRM removals past their 30 days in the CRM Trash.
    CrmTrash,
    /// Notifications older than 30 days.
    Notifications,
    /// Sign-in and mailbox link attempts older than a day.
    LinkAttempts,
    /// Stored copies of email attachments whose email is gone; the email
    /// workers erase them.
    EmailAttachments,
    /// Stored pictures of emails and contact photos that nothing uses.
    EmailPictures,
    /// Uploaded files of deleted messages that nothing else uses.
    MessageFiles,
}

/// Whether a run only looks or also erases.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Mode {
    /// Count and list. Writes nothing.
    Preview,
    /// Erase, up to the limit.
    Erase,
}

/// The bounds every job of one run shares.
#[derive(Clone, Copy, Debug)]
pub struct Bounds {
    /// The database's time when the run started.
    pub now: DateTime<Utc>,
    /// The most items one job erases.
    pub limit: u32,
    /// The most items one job lists.
    pub list: u32,
    /// No job starts another item at or after this.
    pub stop_at: Instant,
}

impl Bounds {
    /// Trash from before this may be erased.
    pub fn trash_cutoff(&self) -> DateTime<Utc> {
        self.now - TRASH_RETENTION
    }

    /// Whether the run's time is up.
    pub fn out_of_time(&self) -> bool {
        Instant::now() >= self.stop_at
    }
}

/// One thing a job would erase. It has no name or owner: reports get pasted
/// into tickets and logs.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Candidate {
    /// The item's id.
    pub id: String,
    /// When its time ran from: trashed, created, or due, by job.
    pub since: Option<DateTime<Utc>>,
}

/// What is due, before anything is erased.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Due {
    /// Everything that may be erased now.
    pub count: u64,
    /// Old enough, but kept because something still needs it.
    pub held: u64,
    /// The oldest of them, up to the run's list bound.
    pub oldest: Vec<Candidate>,
}

/// What a job did.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Erased {
    /// Erased by this program.
    pub erased: u64,
    /// Handed to the service that erases them, or made ready for a later run.
    pub queued: u64,
    /// Items that failed and stay for the next run.
    pub failed: Vec<String>,
}

/// One job's line in the run's report.
#[derive(Clone, Debug, Serialize)]
pub struct JobReport {
    /// The job.
    pub job: Job,
    /// What was due when the job started.
    pub due: Option<Due>,
    /// What it erased; `None` in a preview.
    pub erased: Option<Erased>,
    /// The job stopped before its end. The log has the cause.
    pub stopped_by_error: bool,
}

impl JobReport {
    /// Whether everything the job tried worked.
    pub fn succeeded(&self) -> bool {
        !self.stopped_by_error
            && self
                .erased
                .as_ref()
                .is_none_or(|erased| erased.failed.is_empty())
    }
}
