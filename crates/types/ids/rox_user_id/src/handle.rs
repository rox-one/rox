use std::fmt;

mod claim_names;
pub use claim_names::RESERVED_HANDLES;

#[cfg(test)]
mod test;

/// The domain used for first-party Rox mailbox addresses.
pub const ROX_MAIL_DOMAIN: &str = "rox.one";

// Frozen read-time exclusions from the previous validator. Expanding them would
// invalidate existing mailboxes, login callbacks and profile lookups. New names
// only enter the generated admission policy.
const HISTORICAL_EXCLUSIONS: &[&str] = &[
    "postmaster",
    "abuse",
    "admin",
    "administrator",
    "root",
    "support",
    "noreply",
    "no-reply",
    "dmarc",
    "security",
    "hostmaster",
    "webmaster",
    "mailer-daemon",
    "info",
    "billing",
    "help",
    "rox",
    "team",
    "system",
    "mail",
    "www",
    "api",
    "mx",
    "smtp",
    "imap",
    "jmap",
    "autoconfig",
    "autodiscover",
    "mta-sts",
    "sales",
    "legal",
    "privacy",
    "news",
    "newsletter",
    "bounce",
    "bounces",
    "devnull",
    "nobody",
    "test",
    "official",
    "staff",
    "owner",
    // rox-one-web site routes and service paths
    "app",
    "login",
    "account",
    "docs",
    "download",
    "terms",
    "pricing",
    "status",
    "posts",
    "calls",
    "tasks",
    "calendar",
    "forms",
    "crm",
    "spreadsheets",
    "agents",
    "canvas",
    "routines",
    "github",
    "partners",
    "skills",
    "documents",
    "jobs",
    "drive",
    "email",
    "channels",
    "snippets",
    "databases",
    "booking-links",
    "delete-account",
    "replace-apps",
];

/// The shortest handle anyone can claim for themselves or their team.
const MIN_CLAIMED_LENGTH: usize = 3;
/// The shortest handle a platform owner can issue.
const MIN_ISSUED_LENGTH: usize = 2;
const MAX_LENGTH: usize = 32;

/// A validated, lowercase local part of a first-party mailbox address.
#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub struct MailboxHandle(String);

/// A handle does not satisfy the Rox mailbox grammar or is reserved.
#[derive(Clone, Copy, Debug, thiserror::Error, PartialEq, Eq)]
#[error("invalid or reserved mailbox handle")]
pub struct InvalidMailboxHandle;

impl MailboxHandle {
    /// Reads an existing name of 3 to 32 bytes. Use [`Self::parse_claim`] for issuance.
    pub fn parse(value: &str) -> Result<Self, InvalidMailboxHandle> {
        Self::parse_from(MIN_CLAIMED_LENGTH, value)
    }

    /// The grammar of [`Self::parse`] with two-character names allowed. Only a
    /// platform owner can issue one, so use this to read a handle that is
    /// already stored or addressed, never to accept a claim.
    pub fn parse_issued(value: &str) -> Result<Self, InvalidMailboxHandle> {
        Self::parse_from(MIN_ISSUED_LENGTH, value)
    }

    /// [`Self::parse_issued`] after trimming and lowercasing, as
    /// [`Self::parse_normalized`] does for claims.
    pub fn parse_issued_normalized(value: &str) -> Result<Self, InvalidMailboxHandle> {
        Self::parse_issued(&value.trim().to_ascii_lowercase())
    }

    fn parse_from(min_length: usize, value: &str) -> Result<Self, InvalidMailboxHandle> {
        let valid = (min_length..=MAX_LENGTH).contains(&value.len())
            && value.bytes().all(|byte| {
                byte.is_ascii_lowercase() || byte.is_ascii_digit() || b"._-".contains(&byte)
            })
            && !value.starts_with('.')
            && !value.ends_with('.')
            && !value.contains("..")
            && !HISTORICAL_EXCLUSIONS.contains(&value);

        if valid {
            Ok(Self(value.to_owned()))
        } else {
            Err(InvalidMailboxHandle)
        }
    }

    /// Trims surrounding whitespace and normalizes ASCII case to lowercase before
    /// applying the exact same grammar and reserved-name checks as [`Self::parse`].
    pub fn parse_normalized(value: &str) -> Result<Self, InvalidMailboxHandle> {
        let normalized = value.trim().to_ascii_lowercase();
        Self::parse(&normalized)
    }

    /// Normalizes a prospective handle and checks the current admission policy.
    pub fn parse_claim(value: &str) -> Result<Self, InvalidMailboxHandle> {
        let handle = Self::parse_normalized(value)?;
        if handle.reserved_for_claim() {
            return Err(InvalidMailboxHandle);
        }
        Ok(handle)
    }

    /// Whether the name is a service name or too short for anyone to claim.
    /// Existing verified ownership must be checked separately before any replay.
    pub fn reserved_for_claim(&self) -> bool {
        self.0.len() < MIN_CLAIMED_LENGTH || RESERVED_HANDLES.binary_search(&self.as_str()).is_ok()
    }

    /// Returns the handle as its canonical lowercase string.
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// Consumes the handle and returns its canonical string.
    pub fn into_string(self) -> String {
        self.0
    }

    /// The handle a whole first-party address names, whatever its ASCII case.
    pub fn from_email_address(address: &str) -> Option<Self> {
        let (local, domain) = address.trim().rsplit_once('@')?;
        if !domain.eq_ignore_ascii_case(ROX_MAIL_DOMAIN) {
            return None;
        }
        Self::parse_issued_normalized(local).ok()
    }

    /// Returns the first-party address owned by this handle.
    pub fn email_address(&self) -> String {
        format!("{}@{ROX_MAIL_DOMAIN}", self.0)
    }

    /// Returns the canonical public profile URL for this handle.
    pub fn profile_url(&self) -> String {
        format!("https://{ROX_MAIL_DOMAIN}/{}", self.0)
    }
}

impl AsRef<str> for MailboxHandle {
    fn as_ref(&self) -> &str {
        self.as_str()
    }
}

impl fmt::Display for MailboxHandle {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(self.as_str())
    }
}

impl TryFrom<String> for MailboxHandle {
    type Error = InvalidMailboxHandle;

    fn try_from(value: String) -> Result<Self, Self::Error> {
        Self::parse(&value)
    }
}
