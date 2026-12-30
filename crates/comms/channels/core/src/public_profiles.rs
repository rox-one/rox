//! Public profile allowlist projections, explicitly published channels, and
//! read-only channel subscriptions (RX-07).
//!
//! # Security invariants
//! - Public reads (`GET /public/profiles/{handle}` and
//!   `GET /public/profiles/{handle}/channels/{slug}`) emit only allowlisted
//!   fields matching `rox-one-web`'s `PublicProfileProjection` contract.
//!   External login emails, internal IDs, member lists, groups, API keys,
//!   plans, quotas, activity, and private file attachments are never projected.
//! - Private profiles (`visibility = 'private'`) and non-existent handles return
//!   an identical `404 Not Found` response so handle existence cannot be leaked.
//! - Existing internal channel visibility (`ChannelType::Public`) never grants
//!   anonymous web access. Only channels explicitly listed in
//!   `published_channels` with `published_at IS NOT NULL AND unpublished_at IS NULL`
//!   and only explicitly published public entries are served.
//! - Unpublishing a channel or setting the owner's profile to `private`
//!   immediately revokes access for both anonymous visitors and existing
//!   subscribers, and bumps `public_profiles.version` for edge cache invalidation.

use chrono::{DateTime, Utc};
use rox_user_id::handle::{MailboxHandle, ROX_MAIL_DOMAIN};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::future::Future;
use std::net::{Ipv4Addr, Ipv6Addr};
use std::pin::Pin;
use std::sync::{Arc, RwLock};
use thiserror::Error;
use uuid::Uuid;

const MAX_DISPLAY_NAME_LEN: usize = 120;
const MAX_BIO_LEN: usize = 500;
const MAX_LINK_LABEL_LEN: usize = 64;
const MAX_LINKS: usize = 10;
const MAX_CHANNELS: usize = 50;
const MAX_POSTS: usize = 100;
const MAX_POST_TITLE_LEN: usize = 180;
const MAX_POST_BODY_LEN: usize = 4000;
const MAX_URL_LEN: usize = 2048;
const MAX_PAGES: usize = 100;
const MAX_OWNER_PAGES: usize = 200;
const MAX_CUSTOM_DOMAINS: usize = 20;
const MAX_PAGE_TITLE_LEN: usize = 180;
const MAX_PAGE_DESCRIPTION_LEN: usize = 500;
const MAX_PAGE_SNAPSHOT_LEN: usize = 100_000;
const MAX_PAGE_ENTITY_KIND_LEN: usize = 48;

/// Target hostname users point custom publication domain CNAME records at.
pub const CUSTOM_DOMAIN_CNAME_TARGET: &str = "publish.rox.one";

const RESERVED_PAGE_SLUGS: &[&str] = &[
    "account", "admin", "api", "app", "assets", "auth", "book", "channels", "docs", "domains",
    "form", "health", "internal", "join", "login", "logout", "mcp", "meet", "owner", "p", "pages",
    "profile", "public", "settings", "signup", "static", "teams",
];

const BLOCKED_AVATAR_PATH_PREFIXES: &[&str] = &["/dss", "/private", "/internal", "/api/files"];

const PRIVATE_AVATAR_QUERY_KEYS: &[&str] = &[
    "access_token",
    "auth",
    "awsaccesskeyid",
    "googleaccessid",
    "key",
    "sig",
    "signature",
    "token",
    "x-amz-algorithm",
    "x-amz-credential",
    "x-amz-date",
    "x-amz-expires",
    "x-amz-security-token",
    "x-amz-signature",
    "x-amz-signedheaders",
    "x-goog-algorithm",
    "x-goog-credential",
    "x-goog-date",
    "x-goog-expires",
    "x-goog-signature",
];

/// Boxed `Send` future returned by [`PublicProfileStore`] methods.
pub type StoreFuture<'a, T> =
    Pin<Box<dyn Future<Output = Result<T, PublicProfileError>> + Send + 'a>>;

/// Kind of entity that owns a public profile or published channel.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProfileOwnerKind {
    /// Personal Rox account (`owner_kind = 'account'`).
    Account,
    /// Rox Team (`owner_kind = 'team'`).
    Team,
}

impl ProfileOwnerKind {
    /// Returns the PostgreSQL `owner_kind` text value.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Account => "account",
            Self::Team => "team",
        }
    }

    /// Parses the PostgreSQL `owner_kind` text value.
    pub fn parse(value: &str) -> Result<Self, PublicProfileError> {
        match value {
            "account" => Ok(Self::Account),
            "team" => Ok(Self::Team),
            other => Err(PublicProfileError::Storage(format!(
                "invalid owner_kind: {other}"
            ))),
        }
    }
}

/// Stable owner identity for a public profile (`(owner_kind, owner_id)`).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileOwner {
    /// Owner kind (`account` or `team`).
    pub kind: ProfileOwnerKind,
    /// Owner UUID (`account_id` or `team_id`).
    pub id: Uuid,
}

impl ProfileOwner {
    /// Creates an account profile owner.
    pub fn account(account_id: Uuid) -> Self {
        Self {
            kind: ProfileOwnerKind::Account,
            id: account_id,
        }
    }

    /// Creates a team profile owner.
    pub fn team(team_id: Uuid) -> Self {
        Self {
            kind: ProfileOwnerKind::Team,
            id: team_id,
        }
    }
}

/// Public visibility mode for a profile.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProfileVisibility {
    /// Hidden from public web and anonymous readers (default).
    #[default]
    Private,
    /// Explicitly published on `rox.one/@<handle>`.
    Public,
}

impl ProfileVisibility {
    /// Returns the PostgreSQL `visibility` text value.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Private => "private",
            Self::Public => "public",
        }
    }

    /// Parses the PostgreSQL `visibility` text value.
    pub fn parse(value: &str) -> Result<Self, PublicProfileError> {
        match value {
            "private" => Ok(Self::Private),
            "public" => Ok(Self::Public),
            other => Err(PublicProfileError::Storage(format!(
                "invalid visibility: {other}"
            ))),
        }
    }
}

/// Direct-message intake policy stored on `public_profiles.dm_policy`.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DmPolicy {
    /// Anyone may message directly.
    Everyone,
    /// Unknown senders go through message requests (default).
    #[default]
    Requests,
    /// Only accepted friends may message.
    Friends,
    /// Direct messaging is disabled.
    Nobody,
}

impl DmPolicy {
    /// Returns the PostgreSQL `dm_policy` text value.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Everyone => "everyone",
            Self::Requests => "requests",
            Self::Friends => "friends",
            Self::Nobody => "nobody",
        }
    }

    /// Parses the PostgreSQL `dm_policy` text value.
    pub fn parse(value: &str) -> Result<Self, PublicProfileError> {
        match value {
            "everyone" => Ok(Self::Everyone),
            "requests" => Ok(Self::Requests),
            "friends" => Ok(Self::Friends),
            "nobody" => Ok(Self::Nobody),
            other => Err(PublicProfileError::Storage(format!(
                "invalid dm_policy: {other}"
            ))),
        }
    }
}

/// Subscription policy for an explicitly published channel.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ChannelSubscriptionPolicy {
    /// Any authenticated Rox account can subscribe immediately.
    #[default]
    Open,
    /// Subscriptions require explicit owner approval.
    Approval,
    /// New subscriptions are closed.
    Closed,
}

impl ChannelSubscriptionPolicy {
    /// Returns the PostgreSQL `subscription_policy` text value.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Open => "open",
            Self::Approval => "approval",
            Self::Closed => "closed",
        }
    }

    /// Parses the PostgreSQL `subscription_policy` text value.
    pub fn parse(value: &str) -> Result<Self, PublicProfileError> {
        match value {
            "open" => Ok(Self::Open),
            "approval" => Ok(Self::Approval),
            "closed" => Ok(Self::Closed),
            other => Err(PublicProfileError::Storage(format!(
                "invalid subscription_policy: {other}"
            ))),
        }
    }
}

/// Interactive actions allowed on a public profile page (`rox-one-web` contract).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AllowedProfileAction {
    /// Subscribe to published channels.
    Subscribe,
    /// Add owner to the viewer's personal contact book.
    AddContact,
    /// Send a friend request to a personal account.
    AddFriend,
    /// Start a message or message request.
    Message,
    /// Submit a join application to a Team.
    ApplyTeam,
}

/// Validated external link displayed on a public profile.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicProfileLink {
    /// Human-readable label shown to visitors.
    pub label: String,
    /// Safe public `https://` destination URL.
    pub url: String,
}

/// Strictly allowlisted published channel entry (`rox-one-web` contract).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicChannelPost {
    /// Public post identifier.
    pub id: String,
    /// Optional post headline.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub title: Option<String>,
    /// Public body text (never internal attachments, quotes, or private docs).
    pub body: String,
    /// RFC 3339 publication timestamp.
    pub published_at: String,
}

/// Strictly allowlisted published channel projection (`rox-one-web` contract).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicChannelProjection {
    /// Canonical lowercase channel slug.
    pub slug: String,
    /// Public channel title.
    pub title: String,
    /// Optional public channel description.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// Subscription policy (`open` | `approval` | `closed`).
    pub subscription_policy: ChannelSubscriptionPolicy,
    /// Explicit publication flag required by `rox-one-web`'s fail-closed sanitizer.
    pub published: bool,
    /// RFC 3339 timestamp when the channel was published.
    pub published_at: String,
    /// Explicitly published public entries.
    pub posts: Vec<PublicChannelPost>,
}

/// Strictly allowlisted public profile projection (`rox-one-web` contract).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicProfileProjection {
    /// Explicit public visibility marker required by `rox-one-web`'s fail-closed sanitizer.
    pub visibility: ProfileVisibility,
    /// Owner kind (`account` or `team`).
    pub kind: ProfileOwnerKind,
    /// Canonical lowercase handle without `@`.
    pub handle: String,
    /// Public display name.
    pub display_name: String,
    /// Optional public biography.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bio: Option<String>,
    /// Optional validated public `https://` avatar URL.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub avatar_url: Option<String>,
    /// Explicit opt-in flag indicating whether `<handle>@rox.one` is shown.
    pub show_rox_email: bool,
    /// First-party `<handle>@rox.one` address; present ONLY when `kind == Account && show_rox_email`.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub rox_email: Option<String>,
    /// Validated public `https://` links.
    pub links: Vec<PublicProfileLink>,
    /// Active explicitly published channels.
    pub channels: Vec<PublicChannelProjection>,
    /// Active published pages explicitly shown on the public profile.
    pub pages: Vec<PublicPageSummary>,
    /// Bounded public actions for the owner kind.
    pub allowed_actions: Vec<AllowedProfileAction>,
    /// Search-engine indexing opt-in (defaults to `false`).
    pub allow_indexing: bool,
    /// Monotonic version string used for edge cache invalidation.
    pub version: String,
}

/// DNS verification status for a custom publication domain.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CustomDomainStatus {
    /// DNS TXT record has not yet been verified.
    #[default]
    PendingDns,
    /// DNS TXT record matched the verification token.
    Verified,
    /// Latest verification attempt did not find the expected TXT record.
    Failed,
}

impl CustomDomainStatus {
    /// Returns the PostgreSQL `status` text value.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::PendingDns => "pending_dns",
            Self::Verified => "verified",
            Self::Failed => "failed",
        }
    }

    /// Parses the PostgreSQL `status` text value.
    pub fn parse(value: &str) -> Result<Self, PublicProfileError> {
        match value {
            "pending_dns" => Ok(Self::PendingDns),
            "verified" => Ok(Self::Verified),
            "failed" => Ok(Self::Failed),
            other => Err(PublicProfileError::Storage(format!(
                "invalid custom domain status: {other}"
            ))),
        }
    }
}

/// Allowlisted summary of a published page listed on a public profile.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicPageSummary {
    /// Canonical lowercase page slug.
    pub slug: String,
    /// Custom public page title.
    pub title: String,
    /// Optional short description.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// Kind of source entity (`document`, `database`, etc.).
    pub entity_kind: String,
    /// RFC 3339 timestamp when the page was published.
    pub published_at: String,
    /// Optional verified custom hostname bound to this page.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub custom_domain_hostname: Option<String>,
}

/// Allowlisted projection of a single published page returned to anonymous readers.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicPageProjection {
    /// Canonical lowercase page slug.
    pub slug: String,
    /// Custom public page title.
    pub title: String,
    /// Optional short description.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub description: Option<String>,
    /// Kind of source entity (`document`, `database`, etc.).
    pub entity_kind: String,
    /// Optional safe text/markdown snapshot rendered for public visitors.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub content_snapshot: Option<String>,
    /// RFC 3339 timestamp when the page was published.
    pub published_at: String,
    /// Optional verified custom hostname bound to this page.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub custom_domain_hostname: Option<String>,
}

/// Response payload for `GET /public/profiles/{handle}/pages/{slug}` and
/// `GET /public/domains/{hostname}/pages/{slug}`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicPageResponse {
    /// Canonical lowercase handle without `@`.
    pub handle: String,
    /// Author's public display name.
    pub display_name: String,
    /// Optional validated public `https://` avatar URL.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub avatar_url: Option<String>,
    /// Requested allowlisted published page.
    pub page: PublicPageProjection,
}

/// Response payload for `GET /public/domains/{hostname}`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicDomainResponse {
    /// Verified custom hostname.
    pub hostname: String,
    /// Canonical lowercase owner handle without `@`.
    pub handle: String,
    /// Owner's public display name.
    pub display_name: String,
    /// Optional validated public `https://` avatar URL.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub avatar_url: Option<String>,
    /// Active root page when `root_page_slug` resolves on this domain.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub page: Option<PublicPageProjection>,
    /// Active published pages visible on this domain or owner profile.
    pub pages: Vec<PublicPageSummary>,
    /// Owner's allowlisted public profile projection.
    pub profile: PublicProfileProjection,
}

/// Stored representation of a `published_pages` row (authenticated management).
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishedPageRecord {
    /// Unique published-page record ID.
    pub id: Uuid,
    /// Owner `(owner_kind, owner_id)`.
    pub owner: ProfileOwner,
    /// Optional underlying workspace entity ID.
    pub entity_id: Option<Uuid>,
    /// Source entity kind (e.g. `document`, `database`, `artifact`).
    pub entity_kind: String,
    /// Canonical lowercase URL slug.
    pub slug: String,
    /// Custom title displayed on the public page and profile directory.
    pub custom_title: String,
    /// Optional public description.
    pub description: Option<String>,
    /// Optional public markdown/text snapshot.
    pub content_snapshot: Option<String>,
    /// Whether this page appears in the owner's public profile directory.
    pub show_on_profile: bool,
    /// Optional custom publication domain binding.
    pub custom_domain_id: Option<Uuid>,
    /// Timestamp when publication became active.
    pub published_at: Option<DateTime<Utc>>,
    /// Timestamp when publication was revoked (`None` while active).
    pub unpublished_at: Option<DateTime<Utc>>,
    /// Creation timestamp.
    pub created_at: DateTime<Utc>,
    /// Last update timestamp.
    pub updated_at: DateTime<Utc>,
}

impl PublishedPageRecord {
    /// Returns `true` iff the page is currently published and not revoked.
    pub fn is_active(&self, now: DateTime<Utc>) -> bool {
        self.unpublished_at.is_none()
            && self
                .published_at
                .is_some_and(|published_at| published_at <= now)
    }
}

/// Stored representation of a `custom_publication_domains` row.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CustomDomainRecord {
    /// Unique domain record ID.
    pub id: Uuid,
    /// Owner `(owner_kind, owner_id)`.
    pub owner: ProfileOwner,
    /// Normalized lowercase FQDN.
    pub hostname: String,
    /// Secret TXT verification token (`rox-...`).
    pub verification_token: String,
    /// Current DNS verification status.
    pub status: CustomDomainStatus,
    /// Optional page slug served at `https://<hostname>/`.
    pub root_page_slug: Option<String>,
    /// Timestamp of last successful verification.
    pub verified_at: Option<DateTime<Utc>>,
    /// Creation timestamp.
    pub created_at: DateTime<Utc>,
    /// Last update timestamp.
    pub updated_at: DateTime<Utc>,
}

/// Input payload for publishing or updating a published page.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishPageInput {
    /// Optional underlying workspace entity ID.
    pub entity_id: Option<Uuid>,
    /// Optional source entity kind (defaults to `"document"`).
    pub entity_kind: Option<String>,
    /// Desired URL slug (`[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?`).
    pub slug: String,
    /// Custom title shown publicly.
    pub custom_title: String,
    /// Optional short description.
    pub description: Option<String>,
    /// Text or markdown copy visitors read. Omitted keeps the stored copy, an
    /// empty string clears it.
    pub content_snapshot: Option<String>,
    /// Whether to list this page on the owner's public profile (defaults to `true`).
    pub show_on_profile: Option<bool>,
    /// Optional custom publication domain ID owned by the caller.
    pub custom_domain_id: Option<Uuid>,
    /// Saves the settings of this existing page, slug included, and leaves it
    /// published or unpublished as it is. Omitted publishes.
    pub page_id: Option<Uuid>,
}

/// Input payload for registering a custom publication domain.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateCustomDomainInput {
    /// Lowercase FQDN (excluding `rox.one`, `*.rox.one`, localhost, `.local`, and IPs).
    pub hostname: String,
    /// Optional page slug to serve at the domain root `/`.
    pub root_page_slug: Option<String>,
}

/// Input payload for updating a custom publication domain.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCustomDomainInput {
    /// Optional root page slug (`""` clears the root page).
    pub root_page_slug: Option<String>,
}

/// Response returned by `POST /account/custom-domains/{domain_id}/verify`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerifyCustomDomainResponse {
    /// Updated domain record.
    pub domain: CustomDomainRecord,
    /// Whether the TXT record check succeeded.
    pub verified: bool,
    /// DNS TXT record host the owner should configure.
    pub txt_host: String,
    /// Expected TXT record value.
    pub expected_value: String,
    /// Expected CNAME record target.
    pub cname_target: String,
    /// Human-readable status explanation.
    pub message: String,
}

/// Result of publishing or unpublishing a page, including bumped profile version.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PagePublicationOutcome {
    /// Updated `published_pages` record.
    pub page: PublishedPageRecord,
    /// Incremented `public_profiles.version` for cache invalidation.
    pub profile_version: i64,
}

/// Verifies `_rox-verify.<hostname>` DNS TXT records for custom domains.
pub trait DnsTxtVerifier: Send + Sync {
    /// Returns `Ok(true)` iff `_rox-verify.<hostname>` contains `expected_value`.
    /// `Ok(false)` means DNS answered without it; a lookup that got no answer
    /// is an error.
    fn verify_txt_record<'a>(
        &'a self,
        hostname: &'a str,
        expected_value: &'a str,
    ) -> StoreFuture<'a, bool>;
}

/// Default DNS TXT verifier that never performs outbound network calls.
#[derive(Clone, Copy, Debug, Default)]
pub struct NoopDnsTxtVerifier;

impl DnsTxtVerifier for NoopDnsTxtVerifier {
    fn verify_txt_record<'a>(
        &'a self,
        _hostname: &'a str,
        _expected_value: &'a str,
    ) -> StoreFuture<'a, bool> {
        Box::pin(async { Ok(false) })
    }
}

/// Response payload for `GET /public/profiles/{handle}/channels/{slug}`.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicChannelPageProjection {
    /// Owner's allowlisted public profile projection.
    pub profile: PublicProfileProjection,
    /// Requested allowlisted published channel projection.
    pub channel: PublicChannelProjection,
}

/// Internal stored representation of a `public_profiles` row.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicProfileRecord {
    /// Owner `(owner_kind, owner_id)`.
    pub owner: ProfileOwner,
    /// Current visibility (`private` or `public`).
    pub visibility: ProfileVisibility,
    /// Optional public display name.
    pub display_name: Option<String>,
    /// Optional public bio.
    pub bio: Option<String>,
    /// Optional public `https://` avatar URL.
    pub avatar_public_url: Option<String>,
    /// Validated public `https://` links.
    pub links: Vec<PublicProfileLink>,
    /// Whether `<handle>@rox.one` may be projected for account profiles.
    pub show_rox_email: bool,
    /// Whether search engines may index the public profile.
    pub allow_indexing: bool,
    /// Direct-message intake policy.
    pub dm_policy: DmPolicy,
    /// Monotonic optimistic-lock and cache-invalidation version.
    pub version: i64,
    /// Timestamp of the last mutation.
    pub updated_at: DateTime<Utc>,
}

/// Internal stored representation of a `published_channels` row.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishedChannelRecord {
    /// Unique published-channel record ID.
    pub id: Uuid,
    /// Owner `(owner_kind, owner_id)`.
    pub owner: ProfileOwner,
    /// Internal channel ID associated with this publication.
    pub channel_id: Uuid,
    /// Canonical lowercase public slug.
    pub slug: String,
    /// Public channel title.
    pub title: String,
    /// Optional public channel description.
    pub description: Option<String>,
    /// Timestamp when publication became active.
    pub published_at: Option<DateTime<Utc>>,
    /// Timestamp when publication was revoked (`None` while active).
    pub unpublished_at: Option<DateTime<Utc>>,
    /// Subscription policy for this channel.
    pub subscription_policy: ChannelSubscriptionPolicy,
    /// Creation timestamp.
    pub created_at: DateTime<Utc>,
}

impl PublishedChannelRecord {
    /// Returns `true` iff the channel is currently published and not revoked.
    pub fn is_active(&self, now: DateTime<Utc>) -> bool {
        self.unpublished_at.is_none()
            && self
                .published_at
                .is_some_and(|published_at| published_at <= now)
    }
}

/// Explicitly published entry attached to a [`PublishedChannelRecord`].
///
/// Kept strictly separate from internal channel messages, attachments, and
/// document references so internal history can never be served publicly.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishedChannelPostRecord {
    /// Public post identifier.
    pub id: String,
    /// Parent `published_channels.id`.
    pub published_channel_id: Uuid,
    /// Optional headline.
    pub title: Option<String>,
    /// Public post body.
    pub body: String,
    /// Publication timestamp.
    pub published_at: DateTime<Utc>,
    /// Optional revocation timestamp.
    pub unpublished_at: Option<DateTime<Utc>>,
}

impl PublishedChannelPostRecord {
    /// Returns `true` iff the entry is active at `now`.
    pub fn is_active(&self, now: DateTime<Utc>) -> bool {
        self.unpublished_at.is_none() && self.published_at <= now
    }
}

/// Stored representation of a `channel_subscriptions` row.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelSubscriptionRecord {
    /// Subscriber's immutable Rox `account_id`.
    pub account_id: Uuid,
    /// Target `published_channels.id`.
    pub published_channel_id: Uuid,
    /// Whether notifications are enabled for this subscription.
    pub notifications_enabled: bool,
    /// Last-read timestamp cursor.
    pub read_cursor: Option<DateTime<Utc>>,
    /// Subscription creation timestamp.
    pub created_at: DateTime<Utc>,
}

/// Explicit capability boundary granted by a channel subscription.
///
/// Subscriptions are strictly read-only views over the published feed: they
/// never grant write access to the channel, internal history access, team
/// membership, or access to private documents.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubscriptionAccessCapabilities {
    /// Subscriber can read explicitly published posts while active.
    pub can_read_published_feed: bool,
    /// Always `false`: subscriptions never grant write access to a channel.
    pub can_write_channel: bool,
    /// Always `false`: subscriptions never expose internal channel history.
    pub can_read_internal_history: bool,
    /// Always `false`: subscriptions never grant Team visibility or membership.
    pub can_read_team_members: bool,
    /// Always `false`: subscriptions never grant access to private documents.
    pub can_access_private_documents: bool,
}

impl SubscriptionAccessCapabilities {
    /// Returns the sole valid read-only capability set for a channel subscriber.
    pub const fn read_only_published() -> Self {
        Self {
            can_read_published_feed: true,
            can_write_channel: false,
            can_read_internal_history: false,
            can_read_team_members: false,
            can_access_private_documents: false,
        }
    }
}

/// Authenticated subscriber's read-only view of an active published channel.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SubscribedChannelFeed {
    /// Subscriber's subscription record.
    pub subscription: ChannelSubscriptionRecord,
    /// Canonical handle of the channel owner.
    pub owner_handle: String,
    /// Owner kind (`account` or `team`).
    pub owner_kind: ProfileOwnerKind,
    /// Strictly allowlisted published channel and its published posts.
    pub channel: PublicChannelProjection,
    /// Effective read-only access capabilities.
    pub access: SubscriptionAccessCapabilities,
}

/// Active handle binding resolved from the unified `handles` table.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ActiveHandleBinding {
    /// Canonical lowercase handle.
    pub handle: String,
    /// Bound owner (`account` or `team`).
    pub owner: ProfileOwner,
}

/// Authenticated actor performing a profile, publication, or subscription call.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ProfileActor {
    /// Caller's immutable Rox `account_id`.
    pub account_id: Uuid,
    /// Team IDs where the caller holds owner or admin authority.
    pub admin_team_ids: Vec<Uuid>,
}

impl ProfileActor {
    /// Creates an actor representing an account with no team admin roles.
    pub fn account(account_id: Uuid) -> Self {
        Self {
            account_id,
            admin_team_ids: Vec::new(),
        }
    }

    /// Creates an actor with explicit team admin memberships.
    pub fn with_admin_teams(account_id: Uuid, admin_team_ids: Vec<Uuid>) -> Self {
        Self {
            account_id,
            admin_team_ids,
        }
    }

    /// Returns `true` iff this actor may manage `owner`'s profile and channels.
    pub fn can_manage(&self, owner: ProfileOwner) -> bool {
        match owner.kind {
            ProfileOwnerKind::Account => self.account_id == owner.id,
            ProfileOwnerKind::Team => self.admin_team_ids.contains(&owner.id),
        }
    }
}

/// Audit action emitted when a profile or channel publication changes.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProfileAuditAction {
    /// Profile visibility transitioned from `private` to `public`.
    ProfilePublished,
    /// Profile visibility transitioned from `public` to `private`.
    ProfileHidden,
    /// Profile metadata updated without changing visibility.
    ProfileUpdated,
    /// Channel explicitly published.
    ChannelPublished,
    /// Channel immediately unpublished.
    ChannelUnpublished,
    /// Page explicitly published or updated.
    PagePublished,
    /// Page settings saved without publishing it.
    PageUpdated,
    /// Page immediately unpublished.
    PageUnpublished,
    /// Custom publication domain created.
    CustomDomainCreated,
    /// Custom publication domain verified.
    CustomDomainVerified,
    /// Custom publication domain deleted.
    CustomDomainDeleted,
}

/// Structured audit event recorded for profile and publication mutations.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProfileAuditEvent {
    /// Target profile owner.
    pub owner: ProfileOwner,
    /// Account that performed the mutation.
    pub actor_account_id: Uuid,
    /// Mutation kind.
    pub action: ProfileAuditAction,
    /// Resulting `public_profiles.version`.
    pub profile_version: i64,
    /// Channel slug for channel publication events.
    pub channel_slug: Option<String>,
    /// Event timestamp.
    pub occurred_at: DateTime<Utc>,
}

/// Input payload for updating an account or team public profile.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdatePublicProfileInput {
    /// Optimistic lock version (`0` when creating a profile for the first time).
    pub expected_version: i64,
    /// Optional visibility update (`private` or `public`).
    pub visibility: Option<ProfileVisibility>,
    /// Optional display name update (empty string clears).
    pub display_name: Option<String>,
    /// Optional biography update (empty string clears).
    pub bio: Option<String>,
    /// Optional public `https://` avatar URL update (empty string clears).
    pub avatar_url: Option<String>,
    /// Optional replacement list of validated public `https://` links.
    pub links: Option<Vec<PublicProfileLink>>,
    /// Optional opt-in to display `<handle>@rox.one` (account profiles only).
    pub show_rox_email: Option<bool>,
    /// Optional opt-in to allow search-engine indexing.
    pub allow_indexing: Option<bool>,
    /// Optional DM intake policy update.
    pub dm_policy: Option<DmPolicy>,
}

/// Input payload for publishing a channel under an owner's profile.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishChannelInput {
    /// Underlying internal channel ID.
    pub channel_id: Uuid,
    /// Public slug (`[a-z0-9][a-z0-9_-]{0,63}`, excluding `"join"`).
    pub slug: String,
    /// Public channel title.
    pub title: String,
    /// Optional public channel description.
    pub description: Option<String>,
    /// Subscription policy (`open`, `approval`, or `closed`).
    #[serde(default)]
    pub subscription_policy: ChannelSubscriptionPolicy,
}

/// Input payload for explicitly publishing a single entry in a published channel.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PublishChannelPostInput {
    /// Public identifier of the entry.
    pub id: String,
    /// Optional headline.
    pub title: Option<String>,
    /// Public text body (plain text/markdown, never private attachments).
    pub body: String,
}

/// Input payload for updating a subscriber's own subscription settings.
#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateSubscriptionInput {
    /// Optional notifications toggle.
    pub notifications_enabled: Option<bool>,
    /// Optional read cursor update.
    pub read_cursor: Option<DateTime<Utc>>,
}

/// Domain errors returned by [`PublicProfileService`].
#[derive(Debug, Error, PartialEq, Eq)]
pub enum PublicProfileError {
    /// Profile, channel, or subscription does not exist or is hidden/unpublished.
    #[error("not found")]
    NotFound,
    /// Caller lacks owner/admin permission for the requested mutation.
    #[error("forbidden")]
    Forbidden,
    /// Authentication is missing or invalid.
    #[error("unauthorized")]
    Unauthorized,
    /// Input failed validation (e.g. unsafe URL, invalid slug, oversized text).
    #[error("invalid input: {0}")]
    InvalidInput(String),
    /// Optimistic lock check failed on `public_profiles.version`.
    #[error("version conflict: expected {expected}, actual {actual}")]
    VersionConflict {
        /// Version supplied by the caller.
        expected: i64,
        /// Current stored version.
        actual: i64,
    },
    /// Channel does not accept new subscriptions (`subscription_policy = 'closed'`).
    #[error("subscriptions are closed for this channel")]
    SubscriptionsClosed,
    /// Channel requires owner approval before subscribing (`subscription_policy = 'approval'`).
    #[error("subscription requires owner approval")]
    SubscriptionApprovalRequired,
    /// Underlying persistence failure.
    #[error("storage error: {0}")]
    Storage(String),
}

/// Result of publishing or unpublishing a channel, including the bumped profile version.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChannelPublicationOutcome {
    /// Updated `published_channels` record.
    pub channel: PublishedChannelRecord,
    /// Incremented `public_profiles.version` for edge cache invalidation.
    pub profile_version: i64,
}

/// Persistence port for public profiles, published channels, and subscriptions.
pub trait PublicProfileStore: Send + Sync {
    /// Resolves an active handle (`handles.state = 'active'`) to its owner.
    fn resolve_active_handle<'a>(
        &'a self,
        handle: &'a str,
    ) -> StoreFuture<'a, Option<ActiveHandleBinding>>;

    /// Resolves an owner's active handle from `handles`.
    fn find_active_handle_by_owner<'a>(
        &'a self,
        owner: ProfileOwner,
    ) -> StoreFuture<'a, Option<String>>;

    /// Loads a stored `public_profiles` row by owner.
    fn get_profile_by_owner<'a>(
        &'a self,
        owner: ProfileOwner,
    ) -> StoreFuture<'a, Option<PublicProfileRecord>>;

    /// Creates (`expected_version == 0`) or updates (`expected_version > 0`)
    /// a `public_profiles` row with optimistic version checking.
    fn save_profile_with_version<'a>(
        &'a self,
        record: PublicProfileRecord,
        expected_version: i64,
    ) -> StoreFuture<'a, PublicProfileRecord>;

    /// Lists active published channels (`published_at <= now AND unpublished_at IS NULL`).
    fn list_active_published_channels<'a>(
        &'a self,
        owner: ProfileOwner,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Vec<PublishedChannelRecord>>;

    /// Finds an active published channel by `(owner, slug)`.
    fn get_active_published_channel_by_slug<'a>(
        &'a self,
        owner: ProfileOwner,
        slug: &'a str,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Option<PublishedChannelRecord>>;

    /// Finds a `published_channels` row by primary key regardless of active status.
    fn get_published_channel_by_id<'a>(
        &'a self,
        published_channel_id: Uuid,
    ) -> StoreFuture<'a, Option<PublishedChannelRecord>>;

    /// Publishes (or re-publishes) a channel and increments `public_profiles.version`.
    fn publish_channel<'a>(
        &'a self,
        record: PublishedChannelRecord,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, ChannelPublicationOutcome>;

    /// Immediately marks a published channel as unpublished (`unpublished_at = now`)
    /// and increments `public_profiles.version`.
    fn unpublish_channel<'a>(
        &'a self,
        owner: ProfileOwner,
        slug: &'a str,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, ChannelPublicationOutcome>;

    /// Loads explicitly published posts for a published channel (never internal messages).
    fn list_active_published_posts<'a>(
        &'a self,
        published_channel_id: Uuid,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Vec<PublishedChannelPostRecord>>;

    /// Stores an explicitly published post on a published channel and bumps profile version.
    fn publish_channel_post<'a>(
        &'a self,
        owner: ProfileOwner,
        post: PublishedChannelPostRecord,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, i64>;

    /// Idempotently creates a subscription in `channel_subscriptions`.
    fn upsert_subscription<'a>(
        &'a self,
        account_id: Uuid,
        published_channel_id: Uuid,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, ChannelSubscriptionRecord>;

    /// Removes a subscription from `channel_subscriptions`.
    fn delete_subscription<'a>(
        &'a self,
        account_id: Uuid,
        published_channel_id: Uuid,
    ) -> StoreFuture<'a, bool>;

    /// Loads a single subscription by `(account_id, published_channel_id)`.
    fn get_subscription<'a>(
        &'a self,
        account_id: Uuid,
        published_channel_id: Uuid,
    ) -> StoreFuture<'a, Option<ChannelSubscriptionRecord>>;

    /// Lists all subscriptions owned by `account_id`.
    fn list_subscriptions<'a>(
        &'a self,
        account_id: Uuid,
    ) -> StoreFuture<'a, Vec<ChannelSubscriptionRecord>>;

    /// Updates `notifications_enabled` and/or `read_cursor` on a subscriber's row.
    fn update_subscription<'a>(
        &'a self,
        account_id: Uuid,
        published_channel_id: Uuid,
        input: UpdateSubscriptionInput,
    ) -> StoreFuture<'a, ChannelSubscriptionRecord>;

    /// Records a structured audit event for profile/publication mutations.
    fn record_audit_event<'a>(&'a self, event: ProfileAuditEvent) -> StoreFuture<'a, ()>;

    /// Returns `true` if either account has blocked the other in `account_blocks`.
    fn is_account_blocked_either_way<'a>(
        &'a self,
        account_a: Uuid,
        account_b: Uuid,
    ) -> StoreFuture<'a, bool>;

    /// Lists active published pages marked `show_on_profile = true` (`LIMIT 100`).
    fn list_profile_published_pages<'a>(
        &'a self,
        owner: ProfileOwner,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Vec<PublishedPageRecord>>;

    /// Lists active published pages bound to a specific custom domain (`LIMIT 100`).
    fn list_active_pages_by_domain<'a>(
        &'a self,
        domain_id: Uuid,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Vec<PublishedPageRecord>>;

    /// Lists all pages owned by `owner` (active and unpublished, `LIMIT 200`).
    fn list_owner_pages<'a>(
        &'a self,
        owner: ProfileOwner,
    ) -> StoreFuture<'a, Vec<PublishedPageRecord>>;

    /// Finds an owner's published page record by underlying `entity_id`.
    fn get_owner_page_by_entity<'a>(
        &'a self,
        owner: ProfileOwner,
        entity_id: Uuid,
    ) -> StoreFuture<'a, Option<PublishedPageRecord>>;

    /// Finds an active published page by `(owner, slug)`.
    fn get_active_published_page_by_slug<'a>(
        &'a self,
        owner: ProfileOwner,
        slug: &'a str,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Option<PublishedPageRecord>>;

    /// Publishes or updates a page and increments `public_profiles.version`.
    ///
    /// On an existing page of the same entity, a `content_snapshot` of `None`
    /// keeps the stored copy and a `published_at` of `None` keeps whether and
    /// since when the page is public.
    fn publish_page<'a>(
        &'a self,
        record: PublishedPageRecord,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, PagePublicationOutcome>;

    /// Immediately unpublishes a page (`unpublished_at = now`) and bumps `public_profiles.version`.
    fn unpublish_page<'a>(
        &'a self,
        owner: ProfileOwner,
        slug: &'a str,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, PagePublicationOutcome>;

    /// Lists custom publication domains owned by `owner` (`LIMIT 20`).
    fn list_owner_custom_domains<'a>(
        &'a self,
        owner: ProfileOwner,
    ) -> StoreFuture<'a, Vec<CustomDomainRecord>>;

    /// Finds a custom domain by primary key.
    fn get_custom_domain_by_id<'a>(
        &'a self,
        domain_id: Uuid,
    ) -> StoreFuture<'a, Option<CustomDomainRecord>>;

    /// Finds the verified claim on a normalized hostname. Claims without proof
    /// are never returned, because several owners may hold one.
    fn get_verified_custom_domain<'a>(
        &'a self,
        hostname: &'a str,
    ) -> StoreFuture<'a, Option<CustomDomainRecord>>;

    /// Inserts a new claim on a hostname. Conflicts only with a claim of the
    /// same owner.
    fn create_custom_domain<'a>(
        &'a self,
        record: CustomDomainRecord,
    ) -> StoreFuture<'a, CustomDomainRecord>;

    /// Updates a custom domain's `root_page_slug`.
    fn update_custom_domain_root_slug<'a>(
        &'a self,
        owner: ProfileOwner,
        domain_id: Uuid,
        root_page_slug: Option<String>,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, CustomDomainRecord>;

    /// Updates a custom domain's verification status and `verified_at`.
    /// Verifying a claim fails any other verified claim on the hostname: the
    /// newest DNS proof decides who serves it. The failed claim gets a new
    /// token, so its old record can't take the hostname back.
    fn set_custom_domain_status<'a>(
        &'a self,
        owner: ProfileOwner,
        domain_id: Uuid,
        status: CustomDomainStatus,
        verified_at: Option<DateTime<Utc>>,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, CustomDomainRecord>;

    /// Deletes a custom domain owned by `owner` and clears references from its pages.
    fn delete_custom_domain<'a>(
        &'a self,
        owner: ProfileOwner,
        domain_id: Uuid,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, bool>;
}

fn new_verification_token() -> String {
    format!("rox-{}", Uuid::new_v4().simple())
}

/// Validates and normalizes a public channel slug (`[a-z0-9][a-z0-9_-]{0,63}`, not `"join"`).
pub fn parse_channel_slug(raw: &str) -> Result<String, PublicProfileError> {
    let normalized = raw.trim().to_ascii_lowercase();
    if normalized.is_empty() || normalized.len() > 64 || normalized == "join" {
        return Err(PublicProfileError::InvalidInput(
            "invalid channel slug".to_owned(),
        ));
    }
    let bytes = normalized.as_bytes();
    let first_ok = bytes[0].is_ascii_lowercase() || bytes[0].is_ascii_digit();
    let rest_ok = bytes.iter().all(|byte| {
        byte.is_ascii_lowercase() || byte.is_ascii_digit() || *byte == b'_' || *byte == b'-'
    });
    if !first_ok || !rest_ok {
        return Err(PublicProfileError::InvalidInput(
            "invalid channel slug".to_owned(),
        ));
    }
    Ok(normalized)
}

/// Validates and normalizes a published page slug (`^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$`),
/// rejecting reserved path segments.
pub fn parse_page_slug(raw: &str) -> Result<String, PublicProfileError> {
    let normalized = raw.trim().to_ascii_lowercase();
    if normalized.is_empty() || normalized.len() > 80 {
        return Err(PublicProfileError::InvalidInput(
            "slug must be 1 to 80 lowercase letters, digits, or hyphens".to_owned(),
        ));
    }
    if RESERVED_PAGE_SLUGS.contains(&normalized.as_str()) {
        return Err(PublicProfileError::InvalidInput(
            "slug is reserved".to_owned(),
        ));
    }
    let bytes = normalized.as_bytes();
    let is_alnum = |b: u8| b.is_ascii_lowercase() || b.is_ascii_digit();
    if !is_alnum(bytes[0]) || !is_alnum(bytes[bytes.len() - 1]) {
        return Err(PublicProfileError::InvalidInput(
            "slug must start and end with a letter or digit".to_owned(),
        ));
    }
    if !bytes.iter().all(|b| is_alnum(*b) || *b == b'-') {
        return Err(PublicProfileError::InvalidInput(
            "slug may contain only lowercase letters, digits, and hyphens".to_owned(),
        ));
    }
    Ok(normalized)
}

/// Validates and normalizes a custom publication hostname.
///
/// Requires a lowercase FQDN with at least one dot and rejects `rox.one`,
/// `*.rox.one`, `localhost`, `.local`, `.internal`, `.home.arpa`, IPv4/IPv6
/// literals, and numeric/hex IP obfuscations.
pub fn parse_custom_hostname(raw: &str) -> Result<String, PublicProfileError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.contains(':') || trimmed.contains('[') || trimmed.contains('/')
    {
        return Err(PublicProfileError::InvalidInput(
            "invalid custom hostname".to_owned(),
        ));
    }
    let normalized = trimmed.to_ascii_lowercase();
    let host = normalized.strip_suffix('.').unwrap_or(&normalized);
    if host.is_empty()
        || host.len() > 253
        || !host.contains('.')
        || host.starts_with('.')
        || host.starts_with('-')
        || host.ends_with('-')
        || host.contains("..")
        || !host
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-')
    {
        return Err(PublicProfileError::InvalidInput(
            "invalid custom hostname syntax".to_owned(),
        ));
    }
    if host == "rox.one" || host.ends_with(".rox.one") {
        return Err(PublicProfileError::InvalidInput(
            "rox.one hostnames cannot be added as custom domains".to_owned(),
        ));
    }
    let labels: Vec<&str> = host.split('.').collect();
    if labels.len() < 2 {
        return Err(PublicProfileError::InvalidInput(
            "hostname must include a domain and TLD".to_owned(),
        ));
    }
    for label in &labels {
        if label.is_empty() || label.len() > 63 || label.starts_with('-') || label.ends_with('-') {
            return Err(PublicProfileError::InvalidInput(
                "invalid hostname label".to_owned(),
            ));
        }
    }
    let tld = labels[labels.len() - 1];
    if tld.len() < 2 || !tld.bytes().all(|b| b.is_ascii_lowercase()) {
        return Err(PublicProfileError::InvalidInput(
            "hostname must end with a valid TLD".to_owned(),
        ));
    }
    if is_private_or_internal_hostname(host) {
        return Err(PublicProfileError::InvalidInput(
            "private, local, or IP hostnames are not allowed".to_owned(),
        ));
    }
    Ok(host.to_owned())
}

fn sanitize_entity_kind(raw: Option<&str>) -> String {
    let cleaned = raw
        .unwrap_or("document")
        .trim()
        .to_ascii_lowercase()
        .chars()
        .filter(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || *ch == '_' || *ch == '-')
        .take(MAX_PAGE_ENTITY_KIND_LEN)
        .collect::<String>();
    if cleaned.is_empty() {
        "document".to_owned()
    } else {
        cleaned
    }
}

/// Validates an external profile link URL.
///
/// Strictly requires `https://`, rejects `javascript:`, `data:`, `http://`,
/// embedded credentials, control characters, and private/internal hosts or IPs.
pub fn validate_public_link_url(raw: &str) -> Result<String, PublicProfileError> {
    validate_https_public_url(raw, false)
}

/// Validates a public avatar URL.
///
/// Enforces all [`validate_public_link_url`] rules and additionally blocks
/// internal/private storage path prefixes (`/dss/`, `/private/`, `/internal/`,
/// `/api/files/`), path traversal (`..`), and presigned/auth query parameters.
pub fn validate_public_avatar_url(raw: &str) -> Result<String, PublicProfileError> {
    validate_https_public_url(raw, true)
}

fn validate_https_public_url(
    raw: &str,
    reject_private_paths_and_signed_query: bool,
) -> Result<String, PublicProfileError> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > MAX_URL_LEN {
        return Err(PublicProfileError::InvalidInput(
            "url must be non-empty and at most 2048 bytes".to_owned(),
        ));
    }
    if trimmed
        .bytes()
        .any(|b| b <= 0x1F || b == 0x7F || b.is_ascii_whitespace())
    {
        return Err(PublicProfileError::InvalidInput(
            "url contains forbidden control or whitespace characters".to_owned(),
        ));
    }

    let Some((scheme, rest)) = trimmed.split_once("://") else {
        return Err(PublicProfileError::InvalidInput(
            "url must use https:// scheme".to_owned(),
        ));
    };
    if !scheme.eq_ignore_ascii_case("https") {
        return Err(PublicProfileError::InvalidInput(
            "only https:// URLs are allowed".to_owned(),
        ));
    }

    let split_idx = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let authority = &rest[..split_idx];
    let suffix = &rest[split_idx..];

    if authority.is_empty() || authority.contains('@') || authority.contains('\\') {
        return Err(PublicProfileError::InvalidInput(
            "url authority is invalid or contains credentials".to_owned(),
        ));
    }

    validate_public_authority(authority)?;

    if reject_private_paths_and_signed_query {
        validate_avatar_path_and_query(suffix)?;
    }

    Ok(format!("https://{rest}"))
}

fn validate_public_authority(authority: &str) -> Result<(), PublicProfileError> {
    if let Some(after_open) = authority.strip_prefix('[') {
        let Some((ipv6_str, remainder)) = after_open.split_once(']') else {
            return Err(PublicProfileError::InvalidInput(
                "malformed IPv6 host".to_owned(),
            ));
        };
        if !remainder.is_empty() {
            let Some(port_str) = remainder.strip_prefix(':') else {
                return Err(PublicProfileError::InvalidInput(
                    "malformed port after IPv6 host".to_owned(),
                ));
            };
            validate_port(port_str)?;
        }
        let addr: Ipv6Addr = ipv6_str.parse().map_err(|_| {
            PublicProfileError::InvalidInput("invalid IPv6 host address".to_owned())
        })?;
        if is_private_or_non_global_ipv6(addr) {
            return Err(PublicProfileError::InvalidInput(
                "private or internal IPv6 host is not allowed".to_owned(),
            ));
        }
        return Ok(());
    }

    let host = match authority.rsplit_once(':') {
        Some((h, port_str)) => {
            validate_port(port_str)?;
            h
        }
        None => authority,
    };

    let normalized_host = host.to_ascii_lowercase();
    let trimmed_host = normalized_host.trim_end_matches('.');
    if trimmed_host.is_empty()
        || trimmed_host.starts_with('.')
        || trimmed_host.starts_with('-')
        || trimmed_host.ends_with('-')
        || trimmed_host.contains("..")
        || !trimmed_host
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'.' || b == b'-')
    {
        return Err(PublicProfileError::InvalidInput(
            "invalid hostname syntax".to_owned(),
        ));
    }

    if is_private_or_internal_hostname(trimmed_host) {
        return Err(PublicProfileError::InvalidInput(
            "private or internal host is not allowed".to_owned(),
        ));
    }

    Ok(())
}

fn validate_port(port_str: &str) -> Result<(), PublicProfileError> {
    if port_str.is_empty() || !port_str.bytes().all(|b| b.is_ascii_digit()) {
        return Err(PublicProfileError::InvalidInput("invalid port".to_owned()));
    }
    let port: u16 = port_str
        .parse()
        .map_err(|_| PublicProfileError::InvalidInput("invalid port".to_owned()))?;
    if port == 0 {
        return Err(PublicProfileError::InvalidInput("invalid port".to_owned()));
    }
    Ok(())
}

fn is_private_or_internal_hostname(host: &str) -> bool {
    if matches!(
        host,
        "localhost"
            | "0.0.0.0"
            | "minio"
            | "drive.google.com"
            | "docs.google.com"
            | "googleapis.com"
            | "www.googleapis.com"
            | "metadata.google.internal"
    ) || host.ends_with(".localhost")
        || host.ends_with(".local")
        || host.ends_with(".internal")
        || host.ends_with(".home.arpa")
        || host.ends_with(".googleapis.com")
        || !host.contains('.')
    {
        return true;
    }

    if let Ok(ipv4) = host.parse::<Ipv4Addr>() {
        return is_private_or_non_global_ipv4(ipv4);
    }

    // Reject numeric/octal/hex IP obfuscations such as `0177.0.0.1` or `0x7f.0.0.1`.
    let looks_like_numeric_ip = host.split('.').all(|label| {
        !label.is_empty()
            && (label.bytes().all(|b| b.is_ascii_digit())
                || label.strip_prefix("0x").is_some_and(|hex| {
                    !hex.is_empty() && hex.bytes().all(|b| b.is_ascii_hexdigit())
                }))
    });
    if looks_like_numeric_ip {
        return true;
    }

    false
}

fn is_private_or_non_global_ipv4(ip: Ipv4Addr) -> bool {
    let [a, b, c, _] = ip.octets();
    ip.is_private()
        || ip.is_loopback()
        || ip.is_link_local()
        || ip.is_unspecified()
        || ip.is_broadcast()
        || ip.is_multicast()
        || ip.is_documentation()
        || (a == 100 && (64..=127).contains(&b))
        || (a == 192 && b == 0 && c == 0)
        || (a == 198 && (b == 18 || b == 19))
        || a >= 240
}

fn is_private_or_non_global_ipv6(ip: Ipv6Addr) -> bool {
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_private_or_non_global_ipv4(v4);
    }
    let segs = ip.segments();
    ip.is_loopback()
        || ip.is_unspecified()
        || ip.is_multicast()
        || segs[..6] == [0, 0, 0, 0, 0, 0]
        || (segs[0] & 0xfe00) == 0xfc00
        || (segs[0] & 0xffc0) == 0xfe80
        || (segs[0] & 0xffc0) == 0xfec0
        || (segs[0] == 0x2001 && segs[1] == 0x0db8)
}

fn validate_avatar_path_and_query(suffix: &str) -> Result<(), PublicProfileError> {
    let without_fragment = suffix.split('#').next().unwrap_or("");
    let (raw_path, raw_query) = match without_fragment.split_once('?') {
        Some((p, q)) => (p, Some(q)),
        None => (without_fragment, None),
    };

    let decoded_once = percent_decode_ascii(raw_path)?;
    let decoded_twice = percent_decode_ascii(&decoded_once)?;
    if decoded_twice.contains('\0') || decoded_twice.contains('\\') || decoded_twice.contains("..")
    {
        return Err(PublicProfileError::InvalidInput(
            "avatar path contains forbidden traversal sequence".to_owned(),
        ));
    }

    let collapsed = collapse_slashes(&decoded_twice).to_ascii_lowercase();
    for prefix in BLOCKED_AVATAR_PATH_PREFIXES {
        if collapsed == *prefix || collapsed.starts_with(&format!("{prefix}/")) {
            return Err(PublicProfileError::InvalidInput(
                "private or internal avatar URL path is not allowed".to_owned(),
            ));
        }
    }

    if let Some(query) = raw_query {
        for pair in query.split('&') {
            if pair.is_empty() {
                continue;
            }
            let raw_key = pair.split('=').next().unwrap_or("");
            let key = percent_decode_ascii(raw_key)?.to_ascii_lowercase();
            if PRIVATE_AVATAR_QUERY_KEYS.contains(&key.as_str()) {
                return Err(PublicProfileError::InvalidInput(
                    "presigned or authenticated avatar URL is not allowed".to_owned(),
                ));
            }
        }
    }

    Ok(())
}

fn percent_decode_ascii(input: &str) -> Result<String, PublicProfileError> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut idx = 0;
    while idx < bytes.len() {
        if bytes[idx] == b'%' {
            if idx + 2 >= bytes.len() {
                return Err(PublicProfileError::InvalidInput(
                    "malformed percent encoding in url".to_owned(),
                ));
            }
            let hi = from_hex_nibble(bytes[idx + 1])?;
            let lo = from_hex_nibble(bytes[idx + 2])?;
            out.push((hi << 4) | lo);
            idx += 3;
        } else {
            out.push(bytes[idx]);
            idx += 1;
        }
    }
    String::from_utf8(out).map_err(|_| {
        PublicProfileError::InvalidInput("url contains non-UTF-8 percent encoding".to_owned())
    })
}

fn from_hex_nibble(byte: u8) -> Result<u8, PublicProfileError> {
    match byte {
        b'0'..=b'9' => Ok(byte - b'0'),
        b'a'..=b'f' => Ok(byte - b'a' + 10),
        b'A'..=b'F' => Ok(byte - b'A' + 10),
        _ => Err(PublicProfileError::InvalidInput(
            "malformed percent encoding in url".to_owned(),
        )),
    }
}

fn collapse_slashes(path: &str) -> String {
    let mut out = String::with_capacity(path.len());
    let mut prev_slash = false;
    for ch in path.chars() {
        if ch == '/' {
            if !prev_slash {
                out.push('/');
            }
            prev_slash = true;
        } else {
            out.push(ch);
            prev_slash = false;
        }
    }
    out
}

fn sanitize_text(raw: &str, max_len: usize, allow_newlines: bool) -> Option<String> {
    let cleaned: String = raw
        .chars()
        .filter(|ch| {
            if *ch == '\n' || *ch == '\t' {
                allow_newlines
            } else {
                !ch.is_control()
            }
        })
        .collect();
    let trimmed = cleaned.trim();
    if trimmed.is_empty() {
        return None;
    }
    Some(trimmed.chars().take(max_len).collect())
}

fn compute_allowed_actions(
    kind: ProfileOwnerKind,
    dm_policy: DmPolicy,
) -> Vec<AllowedProfileAction> {
    match kind {
        ProfileOwnerKind::Account => {
            let mut actions = vec![
                AllowedProfileAction::Subscribe,
                AllowedProfileAction::AddContact,
                AllowedProfileAction::AddFriend,
            ];
            if dm_policy != DmPolicy::Nobody {
                actions.push(AllowedProfileAction::Message);
            }
            actions
        }
        ProfileOwnerKind::Team => vec![
            AllowedProfileAction::Subscribe,
            AllowedProfileAction::ApplyTeam,
        ],
    }
}

fn project_channel(
    record: &PublishedChannelRecord,
    posts: &[PublishedChannelPostRecord],
    now: DateTime<Utc>,
) -> Option<PublicChannelProjection> {
    if !record.is_active(now) {
        return None;
    }
    let slug = parse_channel_slug(&record.slug).ok()?;
    let published_at = record.published_at?.to_rfc3339();
    let title =
        sanitize_text(&record.title, MAX_DISPLAY_NAME_LEN, false).unwrap_or_else(|| slug.clone());
    let description = record
        .description
        .as_deref()
        .and_then(|value| sanitize_text(value, MAX_BIO_LEN, true));

    let projected_posts: Vec<PublicChannelPost> = posts
        .iter()
        .filter(|post| post.is_active(now))
        .take(MAX_POSTS)
        .filter_map(|post| {
            let id = sanitize_text(&post.id, 128, false)?;
            let body = sanitize_text(&post.body, MAX_POST_BODY_LEN, true)?;
            let title = post
                .title
                .as_deref()
                .and_then(|value| sanitize_text(value, MAX_POST_TITLE_LEN, false));
            Some(PublicChannelPost {
                id,
                title,
                body,
                published_at: post.published_at.to_rfc3339(),
            })
        })
        .collect();

    Some(PublicChannelProjection {
        slug,
        title,
        description,
        subscription_policy: record.subscription_policy,
        published: true,
        published_at,
        posts: projected_posts,
    })
}

fn project_page_summary(
    record: &PublishedPageRecord,
    domain_hostnames: &HashMap<Uuid, String>,
    now: DateTime<Utc>,
) -> Option<PublicPageSummary> {
    if !record.is_active(now) {
        return None;
    }
    let slug = parse_page_slug(&record.slug).ok()?;
    let published_at = record.published_at?.to_rfc3339();
    let title = sanitize_text(&record.custom_title, MAX_PAGE_TITLE_LEN, false)
        .unwrap_or_else(|| slug.clone());
    let description = record
        .description
        .as_deref()
        .and_then(|value| sanitize_text(value, MAX_PAGE_DESCRIPTION_LEN, true));
    let custom_domain_hostname = record
        .custom_domain_id
        .and_then(|id| domain_hostnames.get(&id).cloned());
    Some(PublicPageSummary {
        slug,
        title,
        description,
        entity_kind: sanitize_entity_kind(Some(&record.entity_kind)),
        published_at,
        custom_domain_hostname,
    })
}

fn project_page_detail(
    record: &PublishedPageRecord,
    domain_hostnames: &HashMap<Uuid, String>,
    now: DateTime<Utc>,
) -> Option<PublicPageProjection> {
    if !record.is_active(now) {
        return None;
    }
    let slug = parse_page_slug(&record.slug).ok()?;
    let published_at = record.published_at?.to_rfc3339();
    let title = sanitize_text(&record.custom_title, MAX_PAGE_TITLE_LEN, false)
        .unwrap_or_else(|| slug.clone());
    let description = record
        .description
        .as_deref()
        .and_then(|value| sanitize_text(value, MAX_PAGE_DESCRIPTION_LEN, true));
    let content_snapshot = record
        .content_snapshot
        .as_deref()
        .and_then(|value| sanitize_text(value, MAX_PAGE_SNAPSHOT_LEN, true));
    let custom_domain_hostname = record
        .custom_domain_id
        .and_then(|id| domain_hostnames.get(&id).cloned());
    Some(PublicPageProjection {
        slug,
        title,
        description,
        entity_kind: sanitize_entity_kind(Some(&record.entity_kind)),
        content_snapshot,
        published_at,
        custom_domain_hostname,
    })
}

fn project_profile(
    handle: &MailboxHandle,
    record: &PublicProfileRecord,
    channels: Vec<PublicChannelProjection>,
    pages: Vec<PublicPageSummary>,
) -> Option<PublicProfileProjection> {
    if record.visibility != ProfileVisibility::Public {
        return None;
    }

    let display_name = record
        .display_name
        .as_deref()
        .and_then(|value| sanitize_text(value, MAX_DISPLAY_NAME_LEN, false))
        .unwrap_or_else(|| format!("@{}", handle.as_str()));
    let bio = record
        .bio
        .as_deref()
        .and_then(|value| sanitize_text(value, MAX_BIO_LEN, true));
    let avatar_url = record
        .avatar_public_url
        .as_deref()
        .and_then(|url| validate_public_avatar_url(url).ok());

    let show_rox_email = record.owner.kind == ProfileOwnerKind::Account && record.show_rox_email;
    let rox_email = show_rox_email.then(|| format!("{}@{ROX_MAIL_DOMAIN}", handle.as_str()));

    let links: Vec<PublicProfileLink> = record
        .links
        .iter()
        .take(MAX_LINKS)
        .filter_map(|link| {
            let url = validate_public_link_url(&link.url).ok()?;
            let label = sanitize_text(&link.label, MAX_LINK_LABEL_LEN, false)?;
            Some(PublicProfileLink { label, url })
        })
        .collect();

    Some(PublicProfileProjection {
        visibility: ProfileVisibility::Public,
        kind: record.owner.kind,
        handle: handle.as_str().to_owned(),
        display_name,
        bio,
        avatar_url,
        show_rox_email,
        rox_email,
        links,
        channels,
        pages,
        allowed_actions: compute_allowed_actions(record.owner.kind, record.dm_policy),
        allow_indexing: record.allow_indexing,
        version: record.version.to_string(),
    })
}

/// Domain service enforcing allowlist projections, ownership/admin checks,
/// optimistic locking, immediate unpublish revocation, and read-only subscriptions.
pub struct PublicProfileService<S: PublicProfileStore> {
    store: Arc<S>,
}

impl<S: PublicProfileStore> Clone for PublicProfileService<S> {
    fn clone(&self) -> Self {
        Self {
            store: Arc::clone(&self.store),
        }
    }
}

impl<S: PublicProfileStore> PublicProfileService<S> {
    /// Creates a new service backed by `store`.
    pub fn new(store: Arc<S>) -> Self {
        Self { store }
    }

    /// Returns a reference to the underlying store.
    pub fn store(&self) -> &S {
        &self.store
    }

    async fn verified_domain_hostnames(
        &self,
        owner: ProfileOwner,
    ) -> Result<HashMap<Uuid, String>, PublicProfileError> {
        let domains = self.store.list_owner_custom_domains(owner).await?;
        Ok(domains
            .into_iter()
            .filter(|domain| domain.status == CustomDomainStatus::Verified)
            .map(|domain| (domain.id, domain.hostname))
            .collect())
    }

    async fn load_projected_profile_pages(
        &self,
        owner: ProfileOwner,
        now: DateTime<Utc>,
    ) -> Result<Vec<PublicPageSummary>, PublicProfileError> {
        let raw_pages = self.store.list_profile_published_pages(owner, now).await?;
        if raw_pages.is_empty() {
            return Ok(Vec::new());
        }
        let domain_hostnames = self.verified_domain_hostnames(owner).await?;
        Ok(raw_pages
            .iter()
            .take(MAX_PAGES)
            .filter_map(|page| project_page_summary(page, &domain_hostnames, now))
            .collect())
    }

    /// Loads an anonymous public profile projection (`GET /public/profiles/{handle}`).
    ///
    /// Returns [`PublicProfileError::NotFound`] identically for invalid handles,
    /// non-existent handles, and private profiles (`visibility = 'private'`).
    pub async fn get_public_profile(
        &self,
        raw_handle: &str,
    ) -> Result<PublicProfileProjection, PublicProfileError> {
        self.get_public_profile_at(raw_handle, Utc::now()).await
    }

    /// Time-parameterized version of [`Self::get_public_profile`] for deterministic testing.
    pub async fn get_public_profile_at(
        &self,
        raw_handle: &str,
        now: DateTime<Utc>,
    ) -> Result<PublicProfileProjection, PublicProfileError> {
        let handle = MailboxHandle::parse_issued_normalized(raw_handle)
            .map_err(|_| PublicProfileError::NotFound)?;
        let binding = self
            .store
            .resolve_active_handle(handle.as_str())
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        let profile = self
            .store
            .get_profile_by_owner(binding.owner)
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        if profile.visibility != ProfileVisibility::Public {
            return Err(PublicProfileError::NotFound);
        }

        let active_channels = self
            .store
            .list_active_published_channels(binding.owner, now)
            .await?;

        let mut projected_channels = Vec::with_capacity(active_channels.len().min(MAX_CHANNELS));
        for channel in active_channels.into_iter().take(MAX_CHANNELS) {
            let posts = self
                .store
                .list_active_published_posts(channel.id, now)
                .await?;
            if let Some(projected) = project_channel(&channel, &posts, now) {
                projected_channels.push(projected);
            }
        }
        let projected_pages = self
            .load_projected_profile_pages(binding.owner, now)
            .await?;

        project_profile(&handle, &profile, projected_channels, projected_pages)
            .ok_or(PublicProfileError::NotFound)
    }

    /// Loads an anonymous published channel page (`GET /public/profiles/{handle}/channels/{slug}`).
    ///
    /// Fails closed with [`PublicProfileError::NotFound`] whenever the owner's
    /// profile is hidden (`visibility = 'private'`) OR the channel is unpublished.
    pub async fn get_public_channel(
        &self,
        raw_handle: &str,
        raw_slug: &str,
    ) -> Result<PublicChannelPageProjection, PublicProfileError> {
        self.get_public_channel_at(raw_handle, raw_slug, Utc::now())
            .await
    }

    /// Time-parameterized version of [`Self::get_public_channel`] for deterministic testing.
    pub async fn get_public_channel_at(
        &self,
        raw_handle: &str,
        raw_slug: &str,
        now: DateTime<Utc>,
    ) -> Result<PublicChannelPageProjection, PublicProfileError> {
        let handle = MailboxHandle::parse_issued_normalized(raw_handle)
            .map_err(|_| PublicProfileError::NotFound)?;
        let slug = parse_channel_slug(raw_slug).map_err(|_| PublicProfileError::NotFound)?;

        let binding = self
            .store
            .resolve_active_handle(handle.as_str())
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        let profile_record = self
            .store
            .get_profile_by_owner(binding.owner)
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        if profile_record.visibility != ProfileVisibility::Public {
            return Err(PublicProfileError::NotFound);
        }

        let channel_record = self
            .store
            .get_active_published_channel_by_slug(binding.owner, &slug, now)
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        if !channel_record.is_active(now) {
            return Err(PublicProfileError::NotFound);
        }

        let channel_posts = self
            .store
            .list_active_published_posts(channel_record.id, now)
            .await?;
        let target_channel = project_channel(&channel_record, &channel_posts, now)
            .ok_or(PublicProfileError::NotFound)?;

        let active_channels = self
            .store
            .list_active_published_channels(binding.owner, now)
            .await?;
        let mut projected_channels = Vec::with_capacity(active_channels.len().min(MAX_CHANNELS));
        for channel in active_channels.into_iter().take(MAX_CHANNELS) {
            if channel.id == channel_record.id {
                projected_channels.push(target_channel.clone());
                continue;
            }
            let posts = self
                .store
                .list_active_published_posts(channel.id, now)
                .await?;
            if let Some(projected) = project_channel(&channel, &posts, now) {
                projected_channels.push(projected);
            }
        }
        let projected_pages = self
            .load_projected_profile_pages(binding.owner, now)
            .await?;

        let profile = project_profile(
            &handle,
            &profile_record,
            projected_channels,
            projected_pages,
        )
        .ok_or(PublicProfileError::NotFound)?;

        Ok(PublicChannelPageProjection {
            profile,
            channel: target_channel,
        })
    }

    /// Updates an account or team public profile with owner/admin authorization,
    /// strict URL validation, optimistic version locking, and audit logging.
    pub async fn update_public_profile(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
        input: UpdatePublicProfileInput,
    ) -> Result<PublicProfileRecord, PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }
        if input.expected_version < 0 {
            return Err(PublicProfileError::InvalidInput(
                "expected_version must be non-negative".to_owned(),
            ));
        }

        let now = Utc::now();
        let existing = self.store.get_profile_by_owner(owner).await?;
        let previous_visibility = existing
            .as_ref()
            .map_or(ProfileVisibility::Private, |row| row.visibility);

        let mut next = existing.unwrap_or(PublicProfileRecord {
            owner,
            visibility: ProfileVisibility::Private,
            display_name: None,
            bio: None,
            avatar_public_url: None,
            links: Vec::new(),
            show_rox_email: false,
            allow_indexing: false,
            dm_policy: DmPolicy::Requests,
            version: 0,
            updated_at: now,
        });

        if let Some(visibility) = input.visibility {
            next.visibility = visibility;
        }
        if let Some(display_name) = input.display_name {
            next.display_name = sanitize_text(&display_name, MAX_DISPLAY_NAME_LEN, false);
        }
        if let Some(bio) = input.bio {
            next.bio = sanitize_text(&bio, MAX_BIO_LEN, true);
        }
        if let Some(avatar_url) = input.avatar_url {
            if avatar_url.trim().is_empty() {
                next.avatar_public_url = None;
            } else {
                next.avatar_public_url = Some(validate_public_avatar_url(&avatar_url)?);
            }
        }
        if let Some(links) = input.links {
            if links.len() > MAX_LINKS {
                return Err(PublicProfileError::InvalidInput(format!(
                    "at most {MAX_LINKS} links are allowed"
                )));
            }
            let mut validated_links = Vec::with_capacity(links.len());
            for link in links {
                let url = validate_public_link_url(&link.url)?;
                let label =
                    sanitize_text(&link.label, MAX_LINK_LABEL_LEN, false).ok_or_else(|| {
                        PublicProfileError::InvalidInput("link label must not be empty".to_owned())
                    })?;
                validated_links.push(PublicProfileLink { label, url });
            }
            next.links = validated_links;
        }
        if let Some(show_rox_email) = input.show_rox_email {
            next.show_rox_email = owner.kind == ProfileOwnerKind::Account && show_rox_email;
        } else if owner.kind != ProfileOwnerKind::Account {
            next.show_rox_email = false;
        }
        if let Some(allow_indexing) = input.allow_indexing {
            next.allow_indexing = allow_indexing;
        }
        if let Some(dm_policy) = input.dm_policy {
            next.dm_policy = dm_policy;
        }
        next.updated_at = now;

        let saved = self
            .store
            .save_profile_with_version(next, input.expected_version)
            .await?;

        let action = match (previous_visibility, saved.visibility) {
            (ProfileVisibility::Private, ProfileVisibility::Public) => {
                ProfileAuditAction::ProfilePublished
            }
            (ProfileVisibility::Public, ProfileVisibility::Private) => {
                ProfileAuditAction::ProfileHidden
            }
            _ => ProfileAuditAction::ProfileUpdated,
        };

        tracing::info!(
            owner_kind = owner.kind.as_str(),
            owner_id = %owner.id,
            actor_account_id = %actor.account_id,
            action = ?action,
            profile_version = saved.version,
            "public profile updated"
        );

        self.store
            .record_audit_event(ProfileAuditEvent {
                owner,
                actor_account_id: actor.account_id,
                action,
                profile_version: saved.version,
                channel_slug: None,
                occurred_at: now,
            })
            .await?;

        Ok(saved)
    }

    /// Explicitly publishes a channel under `owner`'s profile and bumps `public_profiles.version`.
    pub async fn publish_channel(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
        input: PublishChannelInput,
    ) -> Result<ChannelPublicationOutcome, PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }

        let slug = parse_channel_slug(&input.slug)?;
        let title = sanitize_text(&input.title, MAX_DISPLAY_NAME_LEN, false).ok_or_else(|| {
            PublicProfileError::InvalidInput("channel title must not be empty".to_owned())
        })?;
        let description = input
            .description
            .as_deref()
            .and_then(|value| sanitize_text(value, MAX_BIO_LEN, true));

        let now = Utc::now();
        let record = PublishedChannelRecord {
            id: Uuid::now_v7(),
            owner,
            channel_id: input.channel_id,
            slug: slug.clone(),
            title,
            description,
            published_at: Some(now),
            unpublished_at: None,
            subscription_policy: input.subscription_policy,
            created_at: now,
        };

        let outcome = self.store.publish_channel(record, now).await?;

        tracing::info!(
            owner_kind = owner.kind.as_str(),
            owner_id = %owner.id,
            actor_account_id = %actor.account_id,
            channel_slug = %slug,
            profile_version = outcome.profile_version,
            "channel published"
        );

        self.store
            .record_audit_event(ProfileAuditEvent {
                owner,
                actor_account_id: actor.account_id,
                action: ProfileAuditAction::ChannelPublished,
                profile_version: outcome.profile_version,
                channel_slug: Some(slug),
                occurred_at: now,
            })
            .await?;

        Ok(outcome)
    }

    /// Immediately unpublishes a channel (`unpublished_at = NOW()`) and bumps
    /// `public_profiles.version` for cache invalidation.
    pub async fn unpublish_channel(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
        raw_slug: &str,
    ) -> Result<ChannelPublicationOutcome, PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }
        let slug = parse_channel_slug(raw_slug)?;
        let now = Utc::now();

        let outcome = self.store.unpublish_channel(owner, &slug, now).await?;

        tracing::info!(
            owner_kind = owner.kind.as_str(),
            owner_id = %owner.id,
            actor_account_id = %actor.account_id,
            channel_slug = %slug,
            profile_version = outcome.profile_version,
            "channel unpublished"
        );

        self.store
            .record_audit_event(ProfileAuditEvent {
                owner,
                actor_account_id: actor.account_id,
                action: ProfileAuditAction::ChannelUnpublished,
                profile_version: outcome.profile_version,
                channel_slug: Some(slug),
                occurred_at: now,
            })
            .await?;

        Ok(outcome)
    }

    /// Explicitly publishes a public entry into an already-published channel.
    ///
    /// Only the channel owner/admin may publish entries; subscribers receive
    /// [`PublicProfileError::Forbidden`].
    pub async fn publish_channel_post(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
        raw_slug: &str,
        input: PublishChannelPostInput,
    ) -> Result<i64, PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }

        let slug = parse_channel_slug(raw_slug)?;
        let id = sanitize_text(&input.id, 128, false).ok_or_else(|| {
            PublicProfileError::InvalidInput("post id must not be empty".to_owned())
        })?;
        let body = sanitize_text(&input.body, MAX_POST_BODY_LEN, true).ok_or_else(|| {
            PublicProfileError::InvalidInput("post body must not be empty".to_owned())
        })?;
        let title = input
            .title
            .as_deref()
            .and_then(|value| sanitize_text(value, MAX_POST_TITLE_LEN, false));

        let now = Utc::now();
        let channel = self
            .store
            .get_active_published_channel_by_slug(owner, &slug, now)
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        let post = PublishedChannelPostRecord {
            id,
            published_channel_id: channel.id,
            title,
            body,
            published_at: now,
            unpublished_at: None,
        };

        self.store.publish_channel_post(owner, post, now).await
    }

    /// Subscribes an authenticated account to an actively published channel.
    ///
    /// Subscription grants strictly read-only published feed access and NEVER
    /// grants write access, internal history, team access, or private documents.
    pub async fn subscribe_channel(
        &self,
        actor: &ProfileActor,
        raw_handle: &str,
        raw_slug: &str,
    ) -> Result<ChannelSubscriptionRecord, PublicProfileError> {
        let now = Utc::now();
        let handle = MailboxHandle::parse_issued_normalized(raw_handle)
            .map_err(|_| PublicProfileError::NotFound)?;
        let slug = parse_channel_slug(raw_slug).map_err(|_| PublicProfileError::NotFound)?;

        let binding = self
            .store
            .resolve_active_handle(handle.as_str())
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        let profile = self
            .store
            .get_profile_by_owner(binding.owner)
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        if profile.visibility != ProfileVisibility::Public {
            return Err(PublicProfileError::NotFound);
        }

        let channel = self
            .store
            .get_active_published_channel_by_slug(binding.owner, &slug, now)
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        if !channel.is_active(now) {
            return Err(PublicProfileError::NotFound);
        }

        if binding.owner.kind == ProfileOwnerKind::Account
            && actor.account_id != binding.owner.id
            && self
                .store
                .is_account_blocked_either_way(actor.account_id, binding.owner.id)
                .await?
        {
            return Err(PublicProfileError::Forbidden);
        }

        match channel.subscription_policy {
            ChannelSubscriptionPolicy::Open => {}
            ChannelSubscriptionPolicy::Approval => {
                return Err(PublicProfileError::SubscriptionApprovalRequired);
            }
            ChannelSubscriptionPolicy::Closed => {
                return Err(PublicProfileError::SubscriptionsClosed);
            }
        }

        self.store
            .upsert_subscription(actor.account_id, channel.id, now)
            .await
    }

    /// Unsubscribes an authenticated account from a published channel.
    pub async fn unsubscribe_channel(
        &self,
        actor: &ProfileActor,
        published_channel_id: Uuid,
    ) -> Result<bool, PublicProfileError> {
        self.store
            .delete_subscription(actor.account_id, published_channel_id)
            .await
    }

    /// Updates notification preference or read cursor for the caller's own subscription.
    pub async fn update_subscription(
        &self,
        actor: &ProfileActor,
        published_channel_id: Uuid,
        input: UpdateSubscriptionInput,
    ) -> Result<ChannelSubscriptionRecord, PublicProfileError> {
        self.store
            .update_subscription(actor.account_id, published_channel_id, input)
            .await
    }

    /// Reads a subscribed channel's published feed.
    ///
    /// Re-verifies on every call that:
    /// 1. The caller is subscribed to `published_channel_id`.
    /// 2. The channel is still actively published (`unpublished_at IS NULL`).
    /// 3. The channel owner's profile is still `visibility = 'public'` with an active handle.
    ///
    /// Returns [`PublicProfileError::NotFound`] immediately if the channel was
    /// unpublished or the owner hid their profile.
    pub async fn read_subscribed_feed(
        &self,
        actor: &ProfileActor,
        published_channel_id: Uuid,
    ) -> Result<SubscribedChannelFeed, PublicProfileError> {
        self.read_subscribed_feed_at(actor, published_channel_id, Utc::now())
            .await
    }

    /// Time-parameterized version of [`Self::read_subscribed_feed`] for deterministic testing.
    pub async fn read_subscribed_feed_at(
        &self,
        actor: &ProfileActor,
        published_channel_id: Uuid,
        now: DateTime<Utc>,
    ) -> Result<SubscribedChannelFeed, PublicProfileError> {
        let subscription = self
            .store
            .get_subscription(actor.account_id, published_channel_id)
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        let channel_record = self
            .store
            .get_published_channel_by_id(published_channel_id)
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        if !channel_record.is_active(now) {
            return Err(PublicProfileError::NotFound);
        }

        let profile = self
            .store
            .get_profile_by_owner(channel_record.owner)
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        if profile.visibility != ProfileVisibility::Public {
            return Err(PublicProfileError::NotFound);
        }

        let owner_handle = self
            .store
            .find_active_handle_by_owner(channel_record.owner)
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        let posts = self
            .store
            .list_active_published_posts(channel_record.id, now)
            .await?;
        let projected_channel =
            project_channel(&channel_record, &posts, now).ok_or(PublicProfileError::NotFound)?;

        Ok(SubscribedChannelFeed {
            subscription,
            owner_handle,
            owner_kind: channel_record.owner.kind,
            channel: projected_channel,
            access: SubscriptionAccessCapabilities::read_only_published(),
        })
    }

    /// Lists only currently accessible subscribed channels for `actor`,
    /// automatically filtering out unpublished channels and hidden profiles.
    pub async fn list_active_subscribed_feeds(
        &self,
        actor: &ProfileActor,
    ) -> Result<Vec<SubscribedChannelFeed>, PublicProfileError> {
        let now = Utc::now();
        let subscriptions = self.store.list_subscriptions(actor.account_id).await?;
        let mut feeds = Vec::new();
        for subscription in subscriptions {
            if let Ok(feed) = self
                .read_subscribed_feed_at(actor, subscription.published_channel_id, now)
                .await
            {
                feeds.push(feed);
            }
        }
        Ok(feeds)
    }

    /// Loads a single published page for an anonymous visitor
    /// (`GET /public/profiles/{handle}/pages/{slug}`).
    ///
    /// Fails closed with `NotFound` when the handle is missing, profile is
    /// private, or the page is unpublished/missing.
    pub async fn get_public_page(
        &self,
        raw_handle: &str,
        raw_slug: &str,
    ) -> Result<PublicPageResponse, PublicProfileError> {
        self.get_public_page_at(raw_handle, raw_slug, Utc::now())
            .await
    }

    /// Time-parameterized version of [`Self::get_public_page`] for tests.
    pub async fn get_public_page_at(
        &self,
        raw_handle: &str,
        raw_slug: &str,
        now: DateTime<Utc>,
    ) -> Result<PublicPageResponse, PublicProfileError> {
        let handle = MailboxHandle::parse_issued_normalized(raw_handle)
            .map_err(|_| PublicProfileError::NotFound)?;
        let slug = parse_page_slug(raw_slug).map_err(|_| PublicProfileError::NotFound)?;

        let binding = self
            .store
            .resolve_active_handle(handle.as_str())
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        let profile_record = self
            .store
            .get_profile_by_owner(binding.owner)
            .await?
            .ok_or(PublicProfileError::NotFound)?;
        if profile_record.visibility != ProfileVisibility::Public {
            return Err(PublicProfileError::NotFound);
        }

        let page_record = self
            .store
            .get_active_published_page_by_slug(binding.owner, &slug, now)
            .await?
            .ok_or(PublicProfileError::NotFound)?;
        let domain_hostnames = self.verified_domain_hostnames(binding.owner).await?;
        let page = project_page_detail(&page_record, &domain_hostnames, now)
            .ok_or(PublicProfileError::NotFound)?;

        let display_name = profile_record
            .display_name
            .as_deref()
            .and_then(|value| sanitize_text(value, MAX_DISPLAY_NAME_LEN, false))
            .unwrap_or_else(|| format!("@{}", handle.as_str()));
        let avatar_url = profile_record
            .avatar_public_url
            .as_deref()
            .and_then(|url| validate_public_avatar_url(url).ok());

        Ok(PublicPageResponse {
            handle: handle.as_str().to_owned(),
            display_name,
            avatar_url,
            page,
        })
    }

    /// Resolves a verified custom publication domain root (`GET /public/domains/{hostname}`).
    pub async fn get_public_domain(
        &self,
        raw_hostname: &str,
    ) -> Result<PublicDomainResponse, PublicProfileError> {
        self.get_public_domain_at(raw_hostname, Utc::now()).await
    }

    /// Time-parameterized version of [`Self::get_public_domain`] for tests.
    pub async fn get_public_domain_at(
        &self,
        raw_hostname: &str,
        now: DateTime<Utc>,
    ) -> Result<PublicDomainResponse, PublicProfileError> {
        let hostname =
            parse_custom_hostname(raw_hostname).map_err(|_| PublicProfileError::NotFound)?;
        let domain = self
            .store
            .get_verified_custom_domain(&hostname)
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        let owner_handle = self
            .store
            .find_active_handle_by_owner(domain.owner)
            .await?
            .ok_or(PublicProfileError::NotFound)?;
        let handle = MailboxHandle::parse_issued_normalized(&owner_handle)
            .map_err(|_| PublicProfileError::NotFound)?;

        let profile_record = self
            .store
            .get_profile_by_owner(domain.owner)
            .await?
            .ok_or(PublicProfileError::NotFound)?;
        if profile_record.visibility != ProfileVisibility::Public {
            return Err(PublicProfileError::NotFound);
        }

        let domain_hostnames = HashMap::from([(domain.id, domain.hostname.clone())]);

        let root_page = if let Some(ref root_slug) = domain.root_page_slug {
            if let Some(page_record) = self
                .store
                .get_active_published_page_by_slug(domain.owner, root_slug, now)
                .await?
            {
                if page_record.custom_domain_id.is_none()
                    || page_record.custom_domain_id == Some(domain.id)
                {
                    project_page_detail(&page_record, &domain_hostnames, now)
                } else {
                    None
                }
            } else {
                None
            }
        } else {
            None
        };

        let bound_pages = self
            .store
            .list_active_pages_by_domain(domain.id, now)
            .await?;
        let profile_pages = self
            .store
            .list_profile_published_pages(domain.owner, now)
            .await?;
        let mut seen_slugs = HashSet::new();
        let mut pages = Vec::new();
        for page_record in bound_pages.iter().chain(profile_pages.iter()) {
            if pages.len() >= MAX_PAGES {
                break;
            }
            if page_record.custom_domain_id.is_some()
                && page_record.custom_domain_id != Some(domain.id)
            {
                continue;
            }
            if !seen_slugs.insert(page_record.slug.clone()) {
                continue;
            }
            if let Some(summary) = project_page_summary(page_record, &domain_hostnames, now) {
                pages.push(summary);
            }
        }

        let active_channels = self
            .store
            .list_active_published_channels(domain.owner, now)
            .await?;
        let mut projected_channels = Vec::with_capacity(active_channels.len().min(MAX_CHANNELS));
        for channel in active_channels.into_iter().take(MAX_CHANNELS) {
            let posts = self
                .store
                .list_active_published_posts(channel.id, now)
                .await?;
            if let Some(projected) = project_channel(&channel, &posts, now) {
                projected_channels.push(projected);
            }
        }
        let all_profile_pages = self.load_projected_profile_pages(domain.owner, now).await?;
        let profile = project_profile(
            &handle,
            &profile_record,
            projected_channels,
            all_profile_pages,
        )
        .ok_or(PublicProfileError::NotFound)?;

        Ok(PublicDomainResponse {
            hostname: domain.hostname,
            handle: profile.handle.clone(),
            display_name: profile.display_name.clone(),
            avatar_url: profile.avatar_url.clone(),
            page: root_page,
            pages,
            profile,
        })
    }

    /// Resolves a published page on a verified custom domain
    /// (`GET /public/domains/{hostname}/pages/{slug}`).
    pub async fn get_public_domain_page(
        &self,
        raw_hostname: &str,
        raw_slug: &str,
    ) -> Result<PublicPageResponse, PublicProfileError> {
        self.get_public_domain_page_at(raw_hostname, raw_slug, Utc::now())
            .await
    }

    /// Time-parameterized version of [`Self::get_public_domain_page`] for tests.
    pub async fn get_public_domain_page_at(
        &self,
        raw_hostname: &str,
        raw_slug: &str,
        now: DateTime<Utc>,
    ) -> Result<PublicPageResponse, PublicProfileError> {
        let hostname =
            parse_custom_hostname(raw_hostname).map_err(|_| PublicProfileError::NotFound)?;
        let slug = parse_page_slug(raw_slug).map_err(|_| PublicProfileError::NotFound)?;

        let domain = self
            .store
            .get_verified_custom_domain(&hostname)
            .await?
            .ok_or(PublicProfileError::NotFound)?;

        let owner_handle = self
            .store
            .find_active_handle_by_owner(domain.owner)
            .await?
            .ok_or(PublicProfileError::NotFound)?;
        let handle = MailboxHandle::parse_issued_normalized(&owner_handle)
            .map_err(|_| PublicProfileError::NotFound)?;

        let profile_record = self
            .store
            .get_profile_by_owner(domain.owner)
            .await?
            .ok_or(PublicProfileError::NotFound)?;
        if profile_record.visibility != ProfileVisibility::Public {
            return Err(PublicProfileError::NotFound);
        }

        let page_record = self
            .store
            .get_active_published_page_by_slug(domain.owner, &slug, now)
            .await?
            .ok_or(PublicProfileError::NotFound)?;
        if page_record.custom_domain_id.is_some() && page_record.custom_domain_id != Some(domain.id)
        {
            return Err(PublicProfileError::NotFound);
        }

        let domain_hostnames = HashMap::from([(domain.id, domain.hostname)]);
        let page = project_page_detail(&page_record, &domain_hostnames, now)
            .ok_or(PublicProfileError::NotFound)?;
        let display_name = profile_record
            .display_name
            .as_deref()
            .and_then(|value| sanitize_text(value, MAX_DISPLAY_NAME_LEN, false))
            .unwrap_or_else(|| format!("@{}", handle.as_str()));
        let avatar_url = profile_record
            .avatar_public_url
            .as_deref()
            .and_then(|url| validate_public_avatar_url(url).ok());

        Ok(PublicPageResponse {
            handle: handle.as_str().to_owned(),
            display_name,
            avatar_url,
            page,
        })
    }

    /// Lists all published/draft pages owned by `owner`.
    pub async fn list_owner_pages(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
    ) -> Result<Vec<PublishedPageRecord>, PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }
        self.store.list_owner_pages(owner).await
    }

    /// Loads an owner's published page record associated with `entity_id`.
    pub async fn get_owner_page_by_entity(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
        entity_id: Uuid,
    ) -> Result<PublishedPageRecord, PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }
        self.store
            .get_owner_page_by_entity(owner, entity_id)
            .await?
            .ok_or(PublicProfileError::NotFound)
    }

    /// Publishes or updates a page on `owner`'s profile (and optional custom domain).
    pub async fn publish_page(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
        input: PublishPageInput,
    ) -> Result<PublishedPageRecord, PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }
        let slug = parse_page_slug(&input.slug)?;
        let custom_title = sanitize_text(&input.custom_title, MAX_PAGE_TITLE_LEN, false)
            .ok_or_else(|| {
                PublicProfileError::InvalidInput("custom title must not be empty".to_owned())
            })?;
        let description = input
            .description
            .as_deref()
            .and_then(|value| sanitize_text(value, MAX_PAGE_DESCRIPTION_LEN, true));
        let content_snapshot = input
            .content_snapshot
            .as_deref()
            .map(|value| sanitize_text(value, MAX_PAGE_SNAPSHOT_LEN, true).unwrap_or_default());
        let entity_kind = sanitize_entity_kind(input.entity_kind.as_deref());
        let show_on_profile = input.show_on_profile.unwrap_or(true);

        if let Some(domain_id) = input.custom_domain_id {
            let domain = self
                .store
                .get_custom_domain_by_id(domain_id)
                .await?
                .ok_or_else(|| {
                    PublicProfileError::InvalidInput("custom domain not found".to_owned())
                })?;
            if domain.owner != owner {
                return Err(PublicProfileError::Forbidden);
            }
        }

        let now = Utc::now();
        let edited = match input.page_id {
            Some(page_id) => Some(
                self.store
                    .list_owner_pages(owner)
                    .await?
                    .into_iter()
                    .find(|page| page.id == page_id)
                    .ok_or(PublicProfileError::NotFound)?,
            ),
            None => None,
        };
        let publishes = edited.is_none();
        let (id, entity_id) = edited.map_or_else(
            || (Uuid::now_v7(), input.entity_id),
            |page| (page.id, page.entity_id),
        );
        let record = PublishedPageRecord {
            id,
            owner,
            entity_id,
            entity_kind,
            slug: slug.clone(),
            custom_title,
            description,
            content_snapshot,
            show_on_profile,
            custom_domain_id: input.custom_domain_id,
            published_at: publishes.then_some(now),
            unpublished_at: None,
            created_at: now,
            updated_at: now,
        };

        let outcome = self.store.publish_page(record, now).await?;
        self.store
            .record_audit_event(ProfileAuditEvent {
                owner,
                actor_account_id: actor.account_id,
                action: if publishes {
                    ProfileAuditAction::PagePublished
                } else {
                    ProfileAuditAction::PageUpdated
                },
                profile_version: outcome.profile_version,
                channel_slug: Some(slug),
                occurred_at: now,
            })
            .await?;
        Ok(outcome.page)
    }

    /// Immediately unpublishes a page (`unpublished_at = now`).
    pub async fn unpublish_page(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
        raw_slug: &str,
    ) -> Result<PublishedPageRecord, PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }
        let slug = parse_page_slug(raw_slug)?;
        let now = Utc::now();
        let outcome = self.store.unpublish_page(owner, &slug, now).await?;
        self.store
            .record_audit_event(ProfileAuditEvent {
                owner,
                actor_account_id: actor.account_id,
                action: ProfileAuditAction::PageUnpublished,
                profile_version: outcome.profile_version,
                channel_slug: Some(slug),
                occurred_at: now,
            })
            .await?;
        Ok(outcome.page)
    }

    /// Lists custom publication domains owned by `owner`.
    pub async fn list_owner_custom_domains(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
    ) -> Result<Vec<CustomDomainRecord>, PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }
        self.store.list_owner_custom_domains(owner).await
    }

    /// Registers a new pending custom publication domain for `owner`.
    pub async fn create_custom_domain(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
        input: CreateCustomDomainInput,
    ) -> Result<CustomDomainRecord, PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }
        let hostname = parse_custom_hostname(&input.hostname)?;
        let root_page_slug = match input.root_page_slug.as_deref() {
            Some(raw) if !raw.trim().is_empty() => Some(parse_page_slug(raw)?),
            _ => None,
        };

        let existing_domains = self.store.list_owner_custom_domains(owner).await?;
        if existing_domains.len() >= MAX_CUSTOM_DOMAINS {
            return Err(PublicProfileError::InvalidInput(format!(
                "at most {MAX_CUSTOM_DOMAINS} custom domains are allowed"
            )));
        }
        if existing_domains
            .iter()
            .any(|domain| domain.hostname == hostname)
        {
            return Err(PublicProfileError::VersionConflict {
                expected: 0,
                actual: 1,
            });
        }

        let now = Utc::now();
        let record = CustomDomainRecord {
            id: Uuid::now_v7(),
            owner,
            hostname,
            verification_token: new_verification_token(),
            status: CustomDomainStatus::PendingDns,
            root_page_slug,
            verified_at: None,
            created_at: now,
            updated_at: now,
        };

        let created = self.store.create_custom_domain(record).await?;
        self.store
            .record_audit_event(ProfileAuditEvent {
                owner,
                actor_account_id: actor.account_id,
                action: ProfileAuditAction::CustomDomainCreated,
                profile_version: 0,
                channel_slug: None,
                occurred_at: now,
            })
            .await?;
        Ok(created)
    }

    /// Updates a custom domain's optional root page slug.
    pub async fn update_custom_domain(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
        domain_id: Uuid,
        input: UpdateCustomDomainInput,
    ) -> Result<CustomDomainRecord, PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }
        let existing = self
            .store
            .get_custom_domain_by_id(domain_id)
            .await?
            .ok_or(PublicProfileError::NotFound)?;
        if existing.owner != owner {
            return Err(PublicProfileError::NotFound);
        }
        let root_page_slug = match input.root_page_slug.as_deref() {
            Some(raw) if raw.trim().is_empty() => None,
            Some(raw) => Some(parse_page_slug(raw)?),
            None => existing.root_page_slug,
        };
        let now = Utc::now();
        self.store
            .update_custom_domain_root_slug(owner, domain_id, root_page_slug, now)
            .await
    }

    /// Verifies a custom domain's `_rox-verify.<hostname>` TXT record using `verifier`.
    pub async fn verify_custom_domain<V: DnsTxtVerifier + ?Sized>(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
        domain_id: Uuid,
        verifier: &V,
    ) -> Result<VerifyCustomDomainResponse, PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }
        let existing = self
            .store
            .get_custom_domain_by_id(domain_id)
            .await?
            .ok_or(PublicProfileError::NotFound)?;
        if existing.owner != owner {
            return Err(PublicProfileError::NotFound);
        }

        let txt_host = format!("_rox-verify.{}", existing.hostname);
        let expected_value = format!("rox-verify={}", existing.verification_token);
        let verified = match verifier
            .verify_txt_record(&existing.hostname, &expected_value)
            .await
        {
            Ok(verified) => verified,
            // No answer says nothing about the record, so a verified domain
            // stays online.
            Err(error) => {
                tracing::warn!(?error, %domain_id, "custom domain TXT lookup got no answer");
                return Ok(VerifyCustomDomainResponse {
                    domain: existing,
                    verified: false,
                    txt_host,
                    expected_value,
                    cname_target: CUSTOM_DOMAIN_CNAME_TARGET.to_owned(),
                    message: "DNS could not be checked right now. Nothing changed, try again."
                        .to_owned(),
                });
            }
        };

        let now = Utc::now();
        let status = if verified {
            CustomDomainStatus::Verified
        } else {
            CustomDomainStatus::Failed
        };
        let verified_at = verified.then_some(now);
        let domain = self
            .store
            .set_custom_domain_status(owner, domain_id, status, verified_at, now)
            .await?;

        if verified {
            self.store
                .record_audit_event(ProfileAuditEvent {
                    owner,
                    actor_account_id: actor.account_id,
                    action: ProfileAuditAction::CustomDomainVerified,
                    profile_version: 0,
                    channel_slug: None,
                    occurred_at: now,
                })
                .await?;
        }

        let message = if verified {
            "DNS TXT record verified. Your custom domain is ready.".to_owned()
        } else {
            format!(
                "TXT record not found at {txt_host}. Add {expected_value} and CNAME {CUSTOM_DOMAIN_CNAME_TARGET}, then try again."
            )
        };

        Ok(VerifyCustomDomainResponse {
            domain,
            verified,
            txt_host,
            expected_value,
            cname_target: CUSTOM_DOMAIN_CNAME_TARGET.to_owned(),
            message,
        })
    }

    /// Deletes a custom domain owned by `owner` and unbinds its pages.
    pub async fn delete_custom_domain(
        &self,
        actor: &ProfileActor,
        owner: ProfileOwner,
        domain_id: Uuid,
    ) -> Result<(), PublicProfileError> {
        if !actor.can_manage(owner) {
            return Err(PublicProfileError::Forbidden);
        }
        let now = Utc::now();
        let deleted = self
            .store
            .delete_custom_domain(owner, domain_id, now)
            .await?;
        if !deleted {
            return Err(PublicProfileError::NotFound);
        }
        self.store
            .record_audit_event(ProfileAuditEvent {
                owner,
                actor_account_id: actor.account_id,
                action: ProfileAuditAction::CustomDomainDeleted,
                profile_version: 0,
                channel_slug: None,
                occurred_at: now,
            })
            .await?;
        Ok(())
    }
}

/// Deterministic in-memory implementation of [`PublicProfileStore`] for tests and local harnesses.
#[derive(Default)]
pub struct InMemoryPublicProfileStore {
    state: RwLock<InMemoryState>,
}

#[derive(Default)]
struct InMemoryState {
    handles: HashMap<String, ActiveHandleBinding>,
    profiles: HashMap<ProfileOwner, PublicProfileRecord>,
    channels: HashMap<Uuid, PublishedChannelRecord>,
    posts: HashMap<Uuid, Vec<PublishedChannelPostRecord>>,
    pages: HashMap<Uuid, PublishedPageRecord>,
    custom_domains: HashMap<Uuid, CustomDomainRecord>,
    subscriptions: HashMap<(Uuid, Uuid), ChannelSubscriptionRecord>,
    blocks: HashSet<(Uuid, Uuid)>,
    audit_events: Vec<ProfileAuditEvent>,
}

impl InMemoryPublicProfileStore {
    /// Creates an empty in-memory store.
    pub fn new() -> Self {
        Self::default()
    }

    /// Registers an active handle binding in the in-memory `handles` table.
    pub fn bind_active_handle(
        &self,
        raw_handle: &str,
        owner: ProfileOwner,
    ) -> Result<String, PublicProfileError> {
        let handle = MailboxHandle::parse_issued_normalized(raw_handle).map_err(|_| {
            PublicProfileError::InvalidInput("invalid or reserved handle".to_owned())
        })?;
        let normalized = handle.as_str().to_owned();
        let mut guard = self
            .state
            .write()
            .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
        guard.handles.insert(
            normalized.clone(),
            ActiveHandleBinding {
                handle: normalized.clone(),
                owner,
            },
        );
        Ok(normalized)
    }

    /// Returns a snapshot of recorded audit events.
    pub fn audit_events(&self) -> Vec<ProfileAuditEvent> {
        self.state
            .read()
            .map(|guard| guard.audit_events.clone())
            .unwrap_or_default()
    }

    /// Records a directional block (`blocker -> blocked`) in the in-memory `account_blocks` table.
    pub fn block_account_pair(&self, blocker: Uuid, blocked: Uuid) {
        if let Ok(mut guard) = self.state.write() {
            guard.blocks.insert((blocker, blocked));
        }
    }
}

fn bump_in_memory_profile_version(
    state: &mut InMemoryState,
    owner: ProfileOwner,
    now: DateTime<Utc>,
) -> i64 {
    let entry = state.profiles.entry(owner).or_insert(PublicProfileRecord {
        owner,
        visibility: ProfileVisibility::Private,
        display_name: None,
        bio: None,
        avatar_public_url: None,
        links: Vec::new(),
        show_rox_email: false,
        allow_indexing: false,
        dm_policy: DmPolicy::Requests,
        version: 0,
        updated_at: now,
    });
    entry.version += 1;
    entry.updated_at = now;
    entry.version
}

impl PublicProfileStore for InMemoryPublicProfileStore {
    fn resolve_active_handle<'a>(
        &'a self,
        handle: &'a str,
    ) -> StoreFuture<'a, Option<ActiveHandleBinding>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            Ok(guard.handles.get(handle).cloned())
        })
    }

    fn find_active_handle_by_owner<'a>(
        &'a self,
        owner: ProfileOwner,
    ) -> StoreFuture<'a, Option<String>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            Ok(guard
                .handles
                .values()
                .find(|binding| binding.owner == owner)
                .map(|binding| binding.handle.clone()))
        })
    }

    fn get_profile_by_owner<'a>(
        &'a self,
        owner: ProfileOwner,
    ) -> StoreFuture<'a, Option<PublicProfileRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            Ok(guard.profiles.get(&owner).cloned())
        })
    }

    fn save_profile_with_version<'a>(
        &'a self,
        mut record: PublicProfileRecord,
        expected_version: i64,
    ) -> StoreFuture<'a, PublicProfileRecord> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let current_version = guard
                .profiles
                .get(&record.owner)
                .map_or(0, |row| row.version);
            if current_version != expected_version {
                return Err(PublicProfileError::VersionConflict {
                    expected: expected_version,
                    actual: current_version,
                });
            }
            record.version = current_version + 1;
            guard.profiles.insert(record.owner, record.clone());
            Ok(record)
        })
    }

    fn list_active_published_channels<'a>(
        &'a self,
        owner: ProfileOwner,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Vec<PublishedChannelRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let mut channels: Vec<PublishedChannelRecord> = guard
                .channels
                .values()
                .filter(|ch| ch.owner == owner && ch.is_active(now))
                .cloned()
                .collect();
            channels.sort_by(|a, b| {
                b.published_at
                    .cmp(&a.published_at)
                    .then_with(|| a.slug.cmp(&b.slug))
            });
            channels.truncate(MAX_CHANNELS);
            Ok(channels)
        })
    }

    fn get_active_published_channel_by_slug<'a>(
        &'a self,
        owner: ProfileOwner,
        slug: &'a str,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Option<PublishedChannelRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            Ok(guard
                .channels
                .values()
                .find(|ch| ch.owner == owner && ch.slug == slug && ch.is_active(now))
                .cloned())
        })
    }

    fn get_published_channel_by_id<'a>(
        &'a self,
        published_channel_id: Uuid,
    ) -> StoreFuture<'a, Option<PublishedChannelRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            Ok(guard.channels.get(&published_channel_id).cloned())
        })
    }

    fn publish_channel<'a>(
        &'a self,
        mut record: PublishedChannelRecord,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, ChannelPublicationOutcome> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;

            if let Some(existing_id) = guard
                .channels
                .values()
                .find(|ch| ch.owner == record.owner && ch.slug == record.slug)
                .map(|ch| ch.id)
            {
                record.id = existing_id;
            }
            record.published_at = Some(now);
            record.unpublished_at = None;
            guard.channels.insert(record.id, record.clone());
            let profile_version = bump_in_memory_profile_version(&mut guard, record.owner, now);

            Ok(ChannelPublicationOutcome {
                channel: record,
                profile_version,
            })
        })
    }

    fn unpublish_channel<'a>(
        &'a self,
        owner: ProfileOwner,
        slug: &'a str,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, ChannelPublicationOutcome> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;

            let existing_id = guard
                .channels
                .values()
                .find(|ch| {
                    ch.owner == owner
                        && ch.slug == slug
                        && ch.published_at.is_some()
                        && ch.unpublished_at.is_none()
                })
                .map(|ch| ch.id)
                .ok_or(PublicProfileError::NotFound)?;

            let updated = {
                let channel = guard
                    .channels
                    .get_mut(&existing_id)
                    .ok_or(PublicProfileError::NotFound)?;
                channel.unpublished_at = Some(now);
                channel.clone()
            };

            let profile_version = bump_in_memory_profile_version(&mut guard, owner, now);
            Ok(ChannelPublicationOutcome {
                channel: updated,
                profile_version,
            })
        })
    }

    fn list_active_published_posts<'a>(
        &'a self,
        published_channel_id: Uuid,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Vec<PublishedChannelPostRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let mut posts: Vec<PublishedChannelPostRecord> = guard
                .posts
                .get(&published_channel_id)
                .into_iter()
                .flatten()
                .filter(|post| post.is_active(now))
                .cloned()
                .collect();
            posts.sort_by(|a, b| {
                b.published_at
                    .cmp(&a.published_at)
                    .then_with(|| a.id.cmp(&b.id))
            });
            posts.truncate(MAX_POSTS);
            Ok(posts)
        })
    }

    fn publish_channel_post<'a>(
        &'a self,
        owner: ProfileOwner,
        post: PublishedChannelPostRecord,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, i64> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let entries = guard.posts.entry(post.published_channel_id).or_default();
            if let Some(existing) = entries.iter_mut().find(|item| item.id == post.id) {
                *existing = post;
            } else {
                entries.push(post);
            }
            Ok(bump_in_memory_profile_version(&mut guard, owner, now))
        })
    }

    fn upsert_subscription<'a>(
        &'a self,
        account_id: Uuid,
        published_channel_id: Uuid,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, ChannelSubscriptionRecord> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let entry = guard
                .subscriptions
                .entry((account_id, published_channel_id))
                .or_insert(ChannelSubscriptionRecord {
                    account_id,
                    published_channel_id,
                    notifications_enabled: true,
                    read_cursor: None,
                    created_at: now,
                });
            Ok(entry.clone())
        })
    }

    fn delete_subscription<'a>(
        &'a self,
        account_id: Uuid,
        published_channel_id: Uuid,
    ) -> StoreFuture<'a, bool> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            Ok(guard
                .subscriptions
                .remove(&(account_id, published_channel_id))
                .is_some())
        })
    }

    fn get_subscription<'a>(
        &'a self,
        account_id: Uuid,
        published_channel_id: Uuid,
    ) -> StoreFuture<'a, Option<ChannelSubscriptionRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            Ok(guard
                .subscriptions
                .get(&(account_id, published_channel_id))
                .cloned())
        })
    }

    fn list_subscriptions<'a>(
        &'a self,
        account_id: Uuid,
    ) -> StoreFuture<'a, Vec<ChannelSubscriptionRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let mut subs: Vec<ChannelSubscriptionRecord> = guard
                .subscriptions
                .values()
                .filter(|sub| sub.account_id == account_id)
                .cloned()
                .collect();
            subs.sort_by(|a, b| b.created_at.cmp(&a.created_at));
            Ok(subs)
        })
    }

    fn update_subscription<'a>(
        &'a self,
        account_id: Uuid,
        published_channel_id: Uuid,
        input: UpdateSubscriptionInput,
    ) -> StoreFuture<'a, ChannelSubscriptionRecord> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let sub = guard
                .subscriptions
                .get_mut(&(account_id, published_channel_id))
                .ok_or(PublicProfileError::NotFound)?;
            if let Some(enabled) = input.notifications_enabled {
                sub.notifications_enabled = enabled;
            }
            if let Some(cursor) = input.read_cursor {
                sub.read_cursor = Some(cursor);
            }
            Ok(sub.clone())
        })
    }

    fn record_audit_event<'a>(&'a self, event: ProfileAuditEvent) -> StoreFuture<'a, ()> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            guard.audit_events.push(event);
            Ok(())
        })
    }

    fn is_account_blocked_either_way<'a>(
        &'a self,
        account_a: Uuid,
        account_b: Uuid,
    ) -> StoreFuture<'a, bool> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            Ok(guard.blocks.contains(&(account_a, account_b))
                || guard.blocks.contains(&(account_b, account_a)))
        })
    }

    fn list_profile_published_pages<'a>(
        &'a self,
        owner: ProfileOwner,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Vec<PublishedPageRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let mut pages: Vec<PublishedPageRecord> = guard
                .pages
                .values()
                .filter(|p| p.owner == owner && p.show_on_profile && p.is_active(now))
                .cloned()
                .collect();
            pages.sort_by(|a, b| {
                b.published_at
                    .cmp(&a.published_at)
                    .then_with(|| a.slug.cmp(&b.slug))
            });
            pages.truncate(MAX_PAGES);
            Ok(pages)
        })
    }

    fn list_active_pages_by_domain<'a>(
        &'a self,
        domain_id: Uuid,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Vec<PublishedPageRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let mut pages: Vec<PublishedPageRecord> = guard
                .pages
                .values()
                .filter(|p| p.custom_domain_id == Some(domain_id) && p.is_active(now))
                .cloned()
                .collect();
            pages.sort_by(|a, b| a.slug.cmp(&b.slug));
            pages.truncate(MAX_PAGES);
            Ok(pages)
        })
    }

    fn list_owner_pages<'a>(
        &'a self,
        owner: ProfileOwner,
    ) -> StoreFuture<'a, Vec<PublishedPageRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let mut pages: Vec<PublishedPageRecord> = guard
                .pages
                .values()
                .filter(|p| p.owner == owner)
                .cloned()
                .collect();
            pages.sort_by(|a, b| {
                b.updated_at
                    .cmp(&a.updated_at)
                    .then_with(|| a.slug.cmp(&b.slug))
            });
            pages.truncate(MAX_OWNER_PAGES);
            Ok(pages)
        })
    }

    fn get_owner_page_by_entity<'a>(
        &'a self,
        owner: ProfileOwner,
        entity_id: Uuid,
    ) -> StoreFuture<'a, Option<PublishedPageRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            Ok(guard
                .pages
                .values()
                .find(|p| p.owner == owner && p.entity_id == Some(entity_id))
                .cloned())
        })
    }

    fn get_active_published_page_by_slug<'a>(
        &'a self,
        owner: ProfileOwner,
        slug: &'a str,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Option<PublishedPageRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            Ok(guard
                .pages
                .values()
                .find(|p| p.owner == owner && p.slug == slug && p.is_active(now))
                .cloned())
        })
    }

    fn publish_page<'a>(
        &'a self,
        mut record: PublishedPageRecord,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, PagePublicationOutcome> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;

            let existing_by_slug = guard
                .pages
                .values()
                .find(|p| p.owner == record.owner && p.slug == record.slug)
                .map(|p| (p.id, p.entity_id, p.created_at));
            let existing_page = guard
                .pages
                .values()
                .find(|p| {
                    p.owner == record.owner
                        && (p.id == record.id
                            || (p.entity_id.is_some() && p.entity_id == record.entity_id))
                })
                .map(|p| (p.id, p.created_at));

            if let (Some((slug_id, _, _)), Some((page_id, _))) = (existing_by_slug, existing_page) {
                if slug_id != page_id {
                    return Err(PublicProfileError::VersionConflict {
                        expected: 0,
                        actual: 1,
                    });
                }
            }
            if let Some((_, slug_entity_id, _)) = existing_by_slug {
                if record.entity_id.is_some()
                    && slug_entity_id.is_some()
                    && slug_entity_id != record.entity_id
                {
                    return Err(PublicProfileError::VersionConflict {
                        expected: 0,
                        actual: 1,
                    });
                }
            }

            if let Some((existing_id, created_at)) = existing_page {
                record.id = existing_id;
                record.created_at = created_at;
            } else if let Some((existing_id, _, created_at)) = existing_by_slug {
                record.id = existing_id;
                record.created_at = created_at;
            }
            let stored = guard
                .pages
                .get(&record.id)
                .filter(|page| page.entity_id == record.entity_id);
            if let Some(stored) = stored {
                if record.content_snapshot.is_none() {
                    record.content_snapshot = stored.content_snapshot.clone();
                }
                if record.published_at.is_none() {
                    record.published_at = stored.published_at;
                    record.unpublished_at = stored.unpublished_at;
                }
            }
            record.updated_at = now;
            guard.pages.insert(record.id, record.clone());
            let profile_version = bump_in_memory_profile_version(&mut guard, record.owner, now);
            Ok(PagePublicationOutcome {
                page: record,
                profile_version,
            })
        })
    }

    fn unpublish_page<'a>(
        &'a self,
        owner: ProfileOwner,
        slug: &'a str,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, PagePublicationOutcome> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let existing_id = guard
                .pages
                .values()
                .find(|p| {
                    p.owner == owner
                        && p.slug == slug
                        && p.published_at.is_some()
                        && p.unpublished_at.is_none()
                })
                .map(|p| p.id)
                .ok_or(PublicProfileError::NotFound)?;
            let updated = {
                let page = guard
                    .pages
                    .get_mut(&existing_id)
                    .ok_or(PublicProfileError::NotFound)?;
                page.unpublished_at = Some(now);
                page.updated_at = now;
                page.clone()
            };
            let profile_version = bump_in_memory_profile_version(&mut guard, owner, now);
            Ok(PagePublicationOutcome {
                page: updated,
                profile_version,
            })
        })
    }

    fn list_owner_custom_domains<'a>(
        &'a self,
        owner: ProfileOwner,
    ) -> StoreFuture<'a, Vec<CustomDomainRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let mut domains: Vec<CustomDomainRecord> = guard
                .custom_domains
                .values()
                .filter(|d| d.owner == owner)
                .cloned()
                .collect();
            domains.sort_by(|a, b| b.created_at.cmp(&a.created_at));
            domains.truncate(MAX_CUSTOM_DOMAINS);
            Ok(domains)
        })
    }

    fn get_custom_domain_by_id<'a>(
        &'a self,
        domain_id: Uuid,
    ) -> StoreFuture<'a, Option<CustomDomainRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            Ok(guard.custom_domains.get(&domain_id).cloned())
        })
    }

    fn get_verified_custom_domain<'a>(
        &'a self,
        hostname: &'a str,
    ) -> StoreFuture<'a, Option<CustomDomainRecord>> {
        Box::pin(async move {
            let guard = self
                .state
                .read()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            Ok(guard
                .custom_domains
                .values()
                .find(|d| d.hostname == hostname && d.status == CustomDomainStatus::Verified)
                .cloned())
        })
    }

    fn create_custom_domain<'a>(
        &'a self,
        record: CustomDomainRecord,
    ) -> StoreFuture<'a, CustomDomainRecord> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            if guard
                .custom_domains
                .values()
                .any(|d| d.owner == record.owner && d.hostname == record.hostname)
            {
                return Err(PublicProfileError::VersionConflict {
                    expected: 0,
                    actual: 1,
                });
            }
            guard.custom_domains.insert(record.id, record.clone());
            Ok(record)
        })
    }

    fn update_custom_domain_root_slug<'a>(
        &'a self,
        owner: ProfileOwner,
        domain_id: Uuid,
        root_page_slug: Option<String>,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, CustomDomainRecord> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let domain = guard
                .custom_domains
                .get_mut(&domain_id)
                .filter(|d| d.owner == owner)
                .ok_or(PublicProfileError::NotFound)?;
            domain.root_page_slug = root_page_slug;
            domain.updated_at = now;
            Ok(domain.clone())
        })
    }

    fn set_custom_domain_status<'a>(
        &'a self,
        owner: ProfileOwner,
        domain_id: Uuid,
        status: CustomDomainStatus,
        verified_at: Option<DateTime<Utc>>,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, CustomDomainRecord> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let domain = guard
                .custom_domains
                .get_mut(&domain_id)
                .filter(|d| d.owner == owner)
                .ok_or(PublicProfileError::NotFound)?;
            domain.status = status;
            domain.verified_at = verified_at;
            domain.updated_at = now;
            let updated = domain.clone();
            if status == CustomDomainStatus::Verified {
                for other in guard.custom_domains.values_mut() {
                    if other.id != domain_id
                        && other.hostname == updated.hostname
                        && other.status == CustomDomainStatus::Verified
                    {
                        other.status = CustomDomainStatus::Failed;
                        other.verified_at = None;
                        other.verification_token = new_verification_token();
                        other.updated_at = now;
                    }
                }
            }
            Ok(updated)
        })
    }

    fn delete_custom_domain<'a>(
        &'a self,
        owner: ProfileOwner,
        domain_id: Uuid,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, bool> {
        Box::pin(async move {
            let mut guard = self
                .state
                .write()
                .map_err(|_| PublicProfileError::Storage("in-memory lock poisoned".to_owned()))?;
            let owned = guard
                .custom_domains
                .get(&domain_id)
                .is_some_and(|d| d.owner == owner);
            if !owned {
                return Ok(false);
            }
            guard.custom_domains.remove(&domain_id);
            for page in guard.pages.values_mut() {
                if page.owner == owner && page.custom_domain_id == Some(domain_id) {
                    page.custom_domain_id = None;
                    page.updated_at = now;
                }
            }
            Ok(true)
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[tokio::test]
    async fn t10_public_profile_allowlist_hides_private_fields_and_returns_identical_404_when_hidden_or_missing()
     {
        let store = Arc::new(InMemoryPublicProfileStore::new());
        let service = Arc::new(PublicProfileService::new(Arc::clone(&store)));

        let alice_id = Uuid::now_v7();
        let stranger_id = Uuid::now_v7();
        let alice_owner = ProfileOwner::account(alice_id);
        let alice_actor = ProfileActor::account(alice_id);
        let stranger_actor = ProfileActor::account(stranger_id);

        store.bind_active_handle("alice", alice_owner).unwrap();

        // Hidden by default: missing handle and private handle behave identically.
        let missing_err = service
            .get_public_profile("nonexistent_user")
            .await
            .unwrap_err();
        let private_err = service.get_public_profile("alice").await.unwrap_err();
        assert_eq!(missing_err, PublicProfileError::NotFound);
        assert_eq!(private_err, PublicProfileError::NotFound);

        // Stranger cannot modify Alice's profile.
        let forbidden = service
            .update_public_profile(
                &stranger_actor,
                alice_owner,
                UpdatePublicProfileInput {
                    expected_version: 0,
                    visibility: Some(ProfileVisibility::Public),
                    ..Default::default()
                },
            )
            .await
            .unwrap_err();
        assert_eq!(forbidden, PublicProfileError::Forbidden);

        // Publish Alice's profile.
        let saved = service
            .update_public_profile(
                &alice_actor,
                alice_owner,
                UpdatePublicProfileInput {
                    expected_version: 0,
                    visibility: Some(ProfileVisibility::Public),
                    display_name: Some("Alice".to_owned()),
                    bio: Some("Systems engineer".to_owned()),
                    avatar_url: Some("https://cdn.rox.one/avatars/alice.png".to_owned()),
                    links: Some(vec![PublicProfileLink {
                        label: "Site".to_owned(),
                        url: "https://alice.example.com".to_owned(),
                    }]),
                    show_rox_email: Some(true),
                    allow_indexing: Some(false),
                    dm_policy: Some(DmPolicy::Requests),
                },
            )
            .await
            .unwrap();
        assert_eq!(saved.version, 1);

        // Optimistic lock rejects stale expected_version.
        let conflict = service
            .update_public_profile(
                &alice_actor,
                alice_owner,
                UpdatePublicProfileInput {
                    expected_version: 0,
                    bio: Some("stale write".to_owned()),
                    ..Default::default()
                },
            )
            .await
            .unwrap_err();
        assert_eq!(
            conflict,
            PublicProfileError::VersionConflict {
                expected: 0,
                actual: 1
            }
        );

        // Publish a channel under Alice's profile.
        let internal_channel_id = Uuid::now_v7();
        let pub_outcome = service
            .publish_channel(
                &alice_actor,
                alice_owner,
                PublishChannelInput {
                    channel_id: internal_channel_id,
                    slug: "updates".to_owned(),
                    title: "Updates".to_owned(),
                    description: Some("Public changelog".to_owned()),
                    subscription_policy: ChannelSubscriptionPolicy::Open,
                },
            )
            .await
            .unwrap();
        assert_eq!(pub_outcome.profile_version, 2);

        let version_after_post = service
            .publish_channel_post(
                &alice_actor,
                alice_owner,
                "updates",
                PublishChannelPostInput {
                    id: "post-1".to_owned(),
                    title: Some("Hello".to_owned()),
                    body: "First public update".to_owned(),
                },
            )
            .await
            .unwrap();
        assert_eq!(version_after_post, 3);

        // Verify strict allowlist JSON shape and zero internal/private fields.
        let projection = service.get_public_profile("ALICE").await.unwrap();
        let json = serde_json::to_value(&projection).unwrap();
        let obj = json.as_object().unwrap();

        let keys: BTreeSet<&str> = obj.keys().map(String::as_str).collect();
        let expected_keys: BTreeSet<&str> = [
            "visibility",
            "kind",
            "handle",
            "displayName",
            "bio",
            "avatarUrl",
            "showRoxEmail",
            "roxEmail",
            "links",
            "channels",
            "pages",
            "allowedActions",
            "allowIndexing",
            "version",
        ]
        .into_iter()
        .collect();
        assert_eq!(keys, expected_keys);

        let serialized = serde_json::to_string(&json).unwrap();
        assert!(!serialized.contains(&alice_id.to_string()));
        assert!(!serialized.contains(&internal_channel_id.to_string()));
        assert!(!serialized.contains("macro|"));
        assert!(!serialized.contains("quota"));
        assert!(!serialized.contains("apiKey"));
        assert!(!serialized.contains("members"));
        assert!(!serialized.contains("loginEmail"));
        assert!(!serialized.contains("attachments"));
        assert_eq!(json["kind"], "account");
        assert_eq!(json["handle"], "alice");
        assert_eq!(json["roxEmail"], "alice@rox.one");
        assert_eq!(json["allowIndexing"], false);
        assert_eq!(json["version"], "3");
        assert_eq!(
            json["allowedActions"],
            serde_json::json!(["subscribe", "add_contact", "add_friend", "message"])
        );

        let channel_page = service
            .get_public_channel("alice", "updates")
            .await
            .unwrap();
        assert_eq!(channel_page.channel.slug, "updates");
        assert_eq!(channel_page.channel.posts.len(), 1);

        // Hiding the profile immediately revokes BOTH profile and all its published channels,
        // increments version for cache invalidation, and records ProfileHidden audit event.
        let hidden = service
            .update_public_profile(
                &alice_actor,
                alice_owner,
                UpdatePublicProfileInput {
                    expected_version: 3,
                    visibility: Some(ProfileVisibility::Private),
                    ..Default::default()
                },
            )
            .await
            .unwrap();
        assert_eq!(hidden.version, 4);

        assert_eq!(
            service.get_public_profile("alice").await.unwrap_err(),
            PublicProfileError::NotFound
        );
        assert_eq!(
            service
                .get_public_channel("alice", "updates")
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );

        let audit_actions: Vec<ProfileAuditAction> = store
            .audit_events()
            .into_iter()
            .map(|event| event.action)
            .collect();
        assert!(audit_actions.contains(&ProfileAuditAction::ProfilePublished));
        assert!(audit_actions.contains(&ProfileAuditAction::ChannelPublished));
        assert!(audit_actions.contains(&ProfileAuditAction::ProfileHidden));
    }

    #[tokio::test]
    async fn t10_rejects_unsafe_links_and_private_avatar_urls_and_controls_rox_email_and_noindex() {
        let store = Arc::new(InMemoryPublicProfileStore::new());
        let service = Arc::new(PublicProfileService::new(Arc::clone(&store)));

        let alice_id = Uuid::now_v7();
        let alice_owner = ProfileOwner::account(alice_id);
        let alice_actor = ProfileActor::account(alice_id);
        store.bind_active_handle("alice", alice_owner).unwrap();

        let unsafe_links = [
            "javascript:alert(1)",
            "data:text/html,<script>alert(1)</script>",
            "http://example.com",
            "https://localhost/admin",
            "https://127.0.0.1/secret",
            "https://169.254.169.254/latest/meta-data/",
            "https://10.0.0.5/internal",
            "https://[::1]/loopback",
            "https://user:pass@example.com/",
            "https://minio/bucket/key",
            "https://service.internal/metrics",
            "https://drive.google.com/file/d/secret",
        ];

        for bad_url in unsafe_links {
            let err = service
                .update_public_profile(
                    &alice_actor,
                    alice_owner,
                    UpdatePublicProfileInput {
                        expected_version: 0,
                        visibility: Some(ProfileVisibility::Public),
                        links: Some(vec![PublicProfileLink {
                            label: "Bad".to_owned(),
                            url: bad_url.to_owned(),
                        }]),
                        ..Default::default()
                    },
                )
                .await
                .unwrap_err();
            assert!(
                matches!(err, PublicProfileError::InvalidInput(_)),
                "expected InvalidInput for link {bad_url}, got {err:?}"
            );
        }

        let unsafe_avatars = [
            "javascript:alert(1)",
            "data:image/png;base64,AAAA",
            "http://cdn.rox.one/avatars/alice.png",
            "https://cdn.rox.one/dss/files/private.png",
            "https://cdn.rox.one/%64ss/files/private.png",
            "https://cdn.rox.one/private/avatar.png",
            "https://cdn.rox.one/api/files/123",
            "https://cdn.rox.one/avatars/alice.png?X-Amz-Signature=deadbeef",
            "https://cdn.rox.one/avatars/alice.png?token=secret",
            "https://192.168.1.10/avatar.png",
            "https://drive.google.com/uc?id=123",
        ];

        for bad_avatar in unsafe_avatars {
            let err = service
                .update_public_profile(
                    &alice_actor,
                    alice_owner,
                    UpdatePublicProfileInput {
                        expected_version: 0,
                        visibility: Some(ProfileVisibility::Public),
                        avatar_url: Some(bad_avatar.to_owned()),
                        ..Default::default()
                    },
                )
                .await
                .unwrap_err();
            assert!(
                matches!(err, PublicProfileError::InvalidInput(_)),
                "expected InvalidInput for avatar {bad_avatar}, got {err:?}"
            );
        }

        // Valid https URLs succeed, roxEmail defaults to omitted, allowIndexing defaults to false.
        let v1 = service
            .update_public_profile(
                &alice_actor,
                alice_owner,
                UpdatePublicProfileInput {
                    expected_version: 0,
                    visibility: Some(ProfileVisibility::Public),
                    display_name: Some("Alice".to_owned()),
                    avatar_url: Some("https://cdn.rox.one/avatars/alice.png".to_owned()),
                    links: Some(vec![PublicProfileLink {
                        label: "Blog".to_owned(),
                        url: "https://example.com/blog".to_owned(),
                    }]),
                    show_rox_email: Some(false),
                    allow_indexing: Some(false),
                    ..Default::default()
                },
            )
            .await
            .unwrap();
        assert_eq!(v1.version, 1);

        let proj_hidden_email = service.get_public_profile("alice").await.unwrap();
        assert_eq!(proj_hidden_email.rox_email, None);
        assert!(!proj_hidden_email.show_rox_email);
        assert!(!proj_hidden_email.allow_indexing);

        // Opting into rox_email and indexing projects them cleanly.
        service
            .update_public_profile(
                &alice_actor,
                alice_owner,
                UpdatePublicProfileInput {
                    expected_version: 1,
                    show_rox_email: Some(true),
                    allow_indexing: Some(true),
                    ..Default::default()
                },
            )
            .await
            .unwrap();
        let proj_opted_in = service.get_public_profile("alice").await.unwrap();
        assert_eq!(proj_opted_in.rox_email.as_deref(), Some("alice@rox.one"));
        assert!(proj_opted_in.show_rox_email);
        assert!(proj_opted_in.allow_indexing);

        // Team profiles never emit roxEmail even if requested, and expose team actions.
        let team_id = Uuid::now_v7();
        let team_owner = ProfileOwner::team(team_id);
        let team_admin = ProfileActor::with_admin_teams(alice_id, vec![team_id]);
        store.bind_active_handle("acme", team_owner).unwrap();

        service
            .update_public_profile(
                &team_admin,
                team_owner,
                UpdatePublicProfileInput {
                    expected_version: 0,
                    visibility: Some(ProfileVisibility::Public),
                    display_name: Some("Acme".to_owned()),
                    show_rox_email: Some(true),
                    ..Default::default()
                },
            )
            .await
            .unwrap();

        let team_proj = service.get_public_profile("acme").await.unwrap();
        assert_eq!(team_proj.kind, ProfileOwnerKind::Team);
        assert_eq!(team_proj.rox_email, None);
        assert!(!team_proj.show_rox_email);
        assert_eq!(
            team_proj.allowed_actions,
            vec![
                AllowedProfileAction::Subscribe,
                AllowedProfileAction::ApplyTeam
            ]
        );
    }

    #[tokio::test]
    async fn t11_subscription_reads_only_published_feed_never_internal_history_or_write_access_and_rechecks_on_unpublish()
     {
        let store = Arc::new(InMemoryPublicProfileStore::new());
        let service = Arc::new(PublicProfileService::new(Arc::clone(&store)));

        let owner_id = Uuid::now_v7();
        let team_id = Uuid::now_v7();
        let subscriber_id = Uuid::now_v7();
        let bystander_id = Uuid::now_v7();

        let team_owner = ProfileOwner::team(team_id);
        let team_admin = ProfileActor::with_admin_teams(owner_id, vec![team_id]);
        let subscriber = ProfileActor::account(subscriber_id);
        let bystander = ProfileActor::account(bystander_id);

        store.bind_active_handle("roxteam", team_owner).unwrap();

        service
            .update_public_profile(
                &team_admin,
                team_owner,
                UpdatePublicProfileInput {
                    expected_version: 0,
                    visibility: Some(ProfileVisibility::Public),
                    display_name: Some("Rox Team".to_owned()),
                    ..Default::default()
                },
            )
            .await
            .unwrap();

        // Simulate an internal team channel with private history/attachments that must NEVER leak.
        let internal_channel_id = Uuid::now_v7();
        let internal_secret_history = [
            "INTERNAL-SECRET-MESSAGE-DO-NOT-LEAK",
            "private-attachment://dss/secret.pdf",
            "private-doc-quote://confidential-roadmap",
        ];

        // Even before explicit publication in `published_channels`, channel is unreachable publicly.
        assert_eq!(
            service
                .get_public_channel("roxteam", "releases")
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );

        let published = service
            .publish_channel(
                &team_admin,
                team_owner,
                PublishChannelInput {
                    channel_id: internal_channel_id,
                    slug: "releases".to_owned(),
                    title: "Release Notes".to_owned(),
                    description: Some("Public announcements".to_owned()),
                    subscription_policy: ChannelSubscriptionPolicy::Open,
                },
            )
            .await
            .unwrap();

        // Explicitly publish one public entry (separate from internal history).
        service
            .publish_channel_post(
                &team_admin,
                team_owner,
                "releases",
                PublishChannelPostInput {
                    id: "rel-1".to_owned(),
                    title: Some("v1.0".to_owned()),
                    body: "Public release note".to_owned(),
                },
            )
            .await
            .unwrap();

        // Closed channel rejects subscriptions.
        service
            .publish_channel(
                &team_admin,
                team_owner,
                PublishChannelInput {
                    channel_id: Uuid::now_v7(),
                    slug: "closed-feed".to_owned(),
                    title: "Closed Feed".to_owned(),
                    description: None,
                    subscription_policy: ChannelSubscriptionPolicy::Closed,
                },
            )
            .await
            .unwrap();
        assert_eq!(
            service
                .subscribe_channel(&subscriber, "roxteam", "closed-feed")
                .await
                .unwrap_err(),
            PublicProfileError::SubscriptionsClosed
        );

        // Subscriber subscribes to the open published channel.
        let sub = service
            .subscribe_channel(&subscriber, "roxteam", "releases")
            .await
            .unwrap();
        assert_eq!(sub.account_id, subscriber_id);
        assert_eq!(sub.published_channel_id, published.channel.id);
        assert!(sub.notifications_enabled);

        // Subscriber can update their own subscription preferences/read cursor; bystander cannot.
        let read_cursor = Utc::now();
        let updated_sub = service
            .update_subscription(
                &subscriber,
                published.channel.id,
                UpdateSubscriptionInput {
                    notifications_enabled: Some(false),
                    read_cursor: Some(read_cursor),
                },
            )
            .await
            .unwrap();
        assert!(!updated_sub.notifications_enabled);
        assert_eq!(updated_sub.read_cursor, Some(read_cursor));
        assert_eq!(
            service
                .update_subscription(
                    &bystander,
                    published.channel.id,
                    UpdateSubscriptionInput {
                        notifications_enabled: Some(true),
                        read_cursor: None,
                    },
                )
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );

        // Both guest and subscriber see ONLY explicitly published posts and NEVER internal history.
        let guest_page = service
            .get_public_channel("roxteam", "releases")
            .await
            .unwrap();
        let sub_feed = service
            .read_subscribed_feed(&subscriber, published.channel.id)
            .await
            .unwrap();

        assert_eq!(guest_page.channel.posts.len(), 1);
        assert_eq!(sub_feed.channel.posts, guest_page.channel.posts);
        let feed_json = serde_json::to_string(&sub_feed).unwrap();
        for secret in internal_secret_history {
            assert!(!feed_json.contains(secret));
        }

        // Subscription grants strictly read-only published feed capabilities: no write/team/doc access.
        assert!(sub_feed.access.can_read_published_feed);
        assert!(!sub_feed.access.can_write_channel);
        assert!(!sub_feed.access.can_read_internal_history);
        assert!(!sub_feed.access.can_read_team_members);
        assert!(!sub_feed.access.can_access_private_documents);

        // Subscriber cannot write/publish to the channel or modify the team profile.
        assert_eq!(
            service
                .publish_channel_post(
                    &subscriber,
                    team_owner,
                    "releases",
                    PublishChannelPostInput {
                        id: "injected".to_owned(),
                        title: None,
                        body: "unauthorized post".to_owned(),
                    },
                )
                .await
                .unwrap_err(),
            PublicProfileError::Forbidden
        );
        assert_eq!(
            service
                .update_public_profile(
                    &subscriber,
                    team_owner,
                    UpdatePublicProfileInput {
                        expected_version: 1,
                        bio: Some("hijack".to_owned()),
                        ..Default::default()
                    },
                )
                .await
                .unwrap_err(),
            PublicProfileError::Forbidden
        );

        // Unpublishing immediately sets unpublished_at, bumps version, and revokes access for
        // BOTH anonymous guests AND existing subscribers.
        let version_before_unpublish = store
            .get_profile_by_owner(team_owner)
            .await
            .unwrap()
            .unwrap()
            .version;
        let unpub = service
            .unpublish_channel(&team_admin, team_owner, "releases")
            .await
            .unwrap();
        assert!(unpub.channel.unpublished_at.is_some());
        assert_eq!(unpub.profile_version, version_before_unpublish + 1);

        assert_eq!(
            service
                .get_public_channel("roxteam", "releases")
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );
        assert_eq!(
            service
                .read_subscribed_feed(&subscriber, published.channel.id)
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );
        assert!(
            service
                .list_active_subscribed_feeds(&subscriber)
                .await
                .unwrap()
                .is_empty()
        );

        // Re-publishing restores subscriber access, then hiding the profile IMMEDIATELY revokes
        // subscriber access again on re-check.
        let republished = service
            .publish_channel(
                &team_admin,
                team_owner,
                PublishChannelInput {
                    channel_id: internal_channel_id,
                    slug: "releases".to_owned(),
                    title: "Release Notes".to_owned(),
                    description: Some("Public announcements".to_owned()),
                    subscription_policy: ChannelSubscriptionPolicy::Open,
                },
            )
            .await
            .unwrap();
        assert_eq!(republished.channel.id, published.channel.id);
        assert!(
            service
                .read_subscribed_feed(&subscriber, published.channel.id)
                .await
                .is_ok()
        );

        service
            .update_public_profile(
                &team_admin,
                team_owner,
                UpdatePublicProfileInput {
                    expected_version: republished.profile_version,
                    visibility: Some(ProfileVisibility::Private),
                    ..Default::default()
                },
            )
            .await
            .unwrap();

        assert_eq!(
            service
                .get_public_channel("roxteam", "releases")
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );
        assert_eq!(
            service
                .read_subscribed_feed(&subscriber, published.channel.id)
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );
    }

    #[tokio::test]
    async fn t11_blocked_user_cannot_subscribe_via_public_profiles() {
        let store = Arc::new(InMemoryPublicProfileStore::new());
        let service = Arc::new(PublicProfileService::new(Arc::clone(&store)));

        let alice_id = Uuid::now_v7();
        let bob_id = Uuid::now_v7();
        let carol_id = Uuid::now_v7();
        let dave_id = Uuid::now_v7();

        let alice_owner = ProfileOwner::account(alice_id);
        let alice_actor = ProfileActor::account(alice_id);
        let bob_actor = ProfileActor::account(bob_id);
        let carol_actor = ProfileActor::account(carol_id);
        let dave_actor = ProfileActor::account(dave_id);

        store.bind_active_handle("alice", alice_owner).unwrap();
        service
            .update_public_profile(
                &alice_actor,
                alice_owner,
                UpdatePublicProfileInput {
                    expected_version: 0,
                    visibility: Some(ProfileVisibility::Public),
                    display_name: Some("Alice".to_owned()),
                    ..Default::default()
                },
            )
            .await
            .unwrap();

        let published = service
            .publish_channel(
                &alice_actor,
                alice_owner,
                PublishChannelInput {
                    channel_id: Uuid::now_v7(),
                    slug: "notes".to_owned(),
                    title: "Alice Notes".to_owned(),
                    description: None,
                    subscription_policy: ChannelSubscriptionPolicy::Open,
                },
            )
            .await
            .unwrap();

        // Owner blocks subscriber (Alice blocks Bob) -> Forbidden.
        store.block_account_pair(alice_id, bob_id);
        assert_eq!(
            service
                .subscribe_channel(&bob_actor, "alice", "notes")
                .await
                .unwrap_err(),
            PublicProfileError::Forbidden
        );
        assert!(
            store
                .get_subscription(bob_id, published.channel.id)
                .await
                .unwrap()
                .is_none()
        );

        // Subscriber blocks owner (Carol blocks Alice) -> Forbidden either way.
        store.block_account_pair(carol_id, alice_id);
        assert_eq!(
            service
                .subscribe_channel(&carol_actor, "alice", "notes")
                .await
                .unwrap_err(),
            PublicProfileError::Forbidden
        );
        assert!(
            store
                .get_subscription(carol_id, published.channel.id)
                .await
                .unwrap()
                .is_none()
        );

        // Non-blocked account (Dave) can still subscribe normally.
        let sub = service
            .subscribe_channel(&dave_actor, "alice", "notes")
            .await
            .expect("unblocked account can subscribe");
        assert_eq!(sub.account_id, dave_id);
        assert_eq!(sub.published_channel_id, published.channel.id);
    }

    #[test]
    fn page_slug_and_custom_hostname_validation() {
        for valid in ["a", "hello-world", "q4-plan-2026", "0", "note1"] {
            assert_eq!(parse_page_slug(valid).unwrap(), valid);
        }
        assert_eq!(parse_page_slug("  My-Note  ").unwrap(), "my-note");

        for invalid in [
            "",
            "-start",
            "end-",
            "has_underscore",
            "has.dot",
            "has space",
            "api",
            "app",
            "login",
            "admin",
            "settings",
            "p",
            "public",
            "mcp",
        ] {
            assert!(
                parse_page_slug(invalid).is_err(),
                "expected invalid slug for {invalid:?}"
            );
        }
        assert!(parse_page_slug(&"a".repeat(81)).is_err());
        assert_eq!(parse_page_slug(&"a".repeat(80)).unwrap().len(), 80);

        for valid_host in ["notes.example.com", "EXAMPLE.ORG", "docs.my-site.io."] {
            assert!(parse_custom_hostname(valid_host).is_ok());
        }
        for invalid_host in [
            "",
            "localhost",
            "foo.localhost",
            "printer.local",
            "service.internal",
            "rox.one",
            "alice.rox.one",
            "127.0.0.1",
            "10.0.0.1",
            "192.168.1.5",
            "::1",
            "[::1]",
            "0177.0.0.1",
            "no-dot",
            "bad..example.com",
            "-lead.example.com",
            "trail-.example.com",
            "example.123",
            "https://notes.example.com",
        ] {
            assert!(
                parse_custom_hostname(invalid_host).is_err(),
                "expected invalid hostname for {invalid_host:?}"
            );
        }
    }

    #[tokio::test]
    async fn publish_pages_profile_visibility_custom_domains_and_revocation() {
        struct StaticVerifier(bool);
        impl DnsTxtVerifier for StaticVerifier {
            fn verify_txt_record<'a>(
                &'a self,
                _hostname: &'a str,
                _expected_value: &'a str,
            ) -> StoreFuture<'a, bool> {
                let ok = self.0;
                Box::pin(async move { Ok(ok) })
            }
        }

        struct DnsOutage;
        impl DnsTxtVerifier for DnsOutage {
            fn verify_txt_record<'a>(
                &'a self,
                _hostname: &'a str,
                _expected_value: &'a str,
            ) -> StoreFuture<'a, bool> {
                Box::pin(async { Err(PublicProfileError::Storage("no answer".to_owned())) })
            }
        }

        let store = Arc::new(InMemoryPublicProfileStore::new());
        let service = Arc::new(PublicProfileService::new(Arc::clone(&store)));
        let alice_id = Uuid::now_v7();
        let bob_id = Uuid::now_v7();
        let alice_owner = ProfileOwner::account(alice_id);
        let alice_actor = ProfileActor::account(alice_id);
        let bob_actor = ProfileActor::account(bob_id);

        store.bind_active_handle("alice", alice_owner).unwrap();
        service
            .update_public_profile(
                &alice_actor,
                alice_owner,
                UpdatePublicProfileInput {
                    expected_version: 0,
                    visibility: Some(ProfileVisibility::Public),
                    display_name: Some("Alice".to_owned()),
                    ..Default::default()
                },
            )
            .await
            .unwrap();

        let domain = service
            .create_custom_domain(
                &alice_actor,
                alice_owner,
                CreateCustomDomainInput {
                    hostname: "notes.alice.example".to_owned(),
                    root_page_slug: Some("roadmap".to_owned()),
                },
            )
            .await
            .unwrap();
        assert_eq!(domain.status, CustomDomainStatus::PendingDns);

        // Unverified custom domain returns 404.
        assert_eq!(
            service
                .get_public_domain("notes.alice.example")
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );

        // Stranger cannot bind or verify Alice's domain.
        assert_eq!(
            service
                .verify_custom_domain(&bob_actor, alice_owner, domain.id, &StaticVerifier(true))
                .await
                .unwrap_err(),
            PublicProfileError::Forbidden
        );

        // Another owner's claim on the hostname, even a proven one, does not
        // stop Alice from proving hers.
        let bob_owner = ProfileOwner::account(bob_id);
        let bob_claim = service
            .create_custom_domain(
                &bob_actor,
                bob_owner,
                CreateCustomDomainInput {
                    hostname: "notes.alice.example".to_owned(),
                    root_page_slug: None,
                },
            )
            .await
            .unwrap();
        service
            .verify_custom_domain(&bob_actor, bob_owner, bob_claim.id, &StaticVerifier(true))
            .await
            .unwrap();

        // Verify domain fails gracefully when DNS returns false, then succeeds when true.
        let failed = service
            .verify_custom_domain(&alice_actor, alice_owner, domain.id, &StaticVerifier(false))
            .await
            .unwrap();
        assert!(!failed.verified);
        assert_eq!(failed.domain.status, CustomDomainStatus::Failed);

        let verified = service
            .verify_custom_domain(&alice_actor, alice_owner, domain.id, &StaticVerifier(true))
            .await
            .unwrap();
        assert!(verified.verified);
        assert_eq!(verified.domain.status, CustomDomainStatus::Verified);

        let doc_id = Uuid::now_v7();
        let page = service
            .publish_page(
                &alice_actor,
                alice_owner,
                PublishPageInput {
                    entity_id: Some(doc_id),
                    entity_kind: Some("document".to_owned()),
                    slug: "roadmap".to_owned(),
                    custom_title: "Product Roadmap".to_owned(),
                    description: Some("Public milestones".to_owned()),
                    content_snapshot: Some("# Roadmap\n\nShip publishing.".to_owned()),
                    show_on_profile: Some(true),
                    custom_domain_id: Some(domain.id),
                    page_id: None,
                },
            )
            .await
            .unwrap();
        assert_eq!(page.slug, "roadmap");

        // Hidden-from-profile page is reachable directly but omitted from profile listing.
        service
            .publish_page(
                &alice_actor,
                alice_owner,
                PublishPageInput {
                    entity_id: Some(Uuid::now_v7()),
                    entity_kind: Some("artifact".to_owned()),
                    slug: "unlisted-demo".to_owned(),
                    custom_title: "Unlisted Demo".to_owned(),
                    description: None,
                    content_snapshot: Some("Demo".to_owned()),
                    show_on_profile: Some(false),
                    custom_domain_id: None,
                    page_id: None,
                },
            )
            .await
            .unwrap();

        let profile = service.get_public_profile("alice").await.unwrap();
        assert_eq!(profile.pages.len(), 1);
        assert_eq!(profile.pages[0].slug, "roadmap");
        assert_eq!(profile.pages[0].title, "Product Roadmap");
        assert_eq!(
            profile.pages[0].custom_domain_hostname.as_deref(),
            Some("notes.alice.example")
        );

        let unlisted = service
            .get_public_page("alice", "unlisted-demo")
            .await
            .unwrap();
        assert_eq!(unlisted.page.title, "Unlisted Demo");

        // Custom domain root resolves root page and slug route resolves directly.
        let resolved = service
            .get_public_domain("notes.alice.example")
            .await
            .unwrap();
        assert_eq!(resolved.handle, "alice");
        assert_eq!(resolved.page.as_ref().unwrap().slug, "roadmap");

        let domain_page = service
            .get_public_domain_page("notes.alice.example", "roadmap")
            .await
            .unwrap();
        assert_eq!(domain_page.page.title, "Product Roadmap");

        // Renaming slug for the same entity moves it cleanly and 404s old slug.
        let renamed = service
            .publish_page(
                &alice_actor,
                alice_owner,
                PublishPageInput {
                    entity_id: Some(doc_id),
                    entity_kind: Some("document".to_owned()),
                    slug: "plan-2027".to_owned(),
                    custom_title: "Plan 2027".to_owned(),
                    description: Some("Updated milestones".to_owned()),
                    content_snapshot: Some("# Plan 2027".to_owned()),
                    show_on_profile: Some(true),
                    custom_domain_id: Some(domain.id),
                    page_id: None,
                },
            )
            .await
            .unwrap();
        assert_eq!(renamed.id, page.id);
        assert_eq!(
            service
                .get_public_page("alice", "roadmap")
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );
        assert_eq!(
            service
                .get_public_page("alice", "plan-2027")
                .await
                .unwrap()
                .page
                .title,
            "Plan 2027"
        );

        // Saving settings keeps the text; a DNS outage keeps the domain online.
        let settings = |title: &str| PublishPageInput {
            entity_id: None,
            entity_kind: Some("document".to_owned()),
            slug: "plan-2027".to_owned(),
            custom_title: title.to_owned(),
            description: None,
            content_snapshot: None,
            show_on_profile: Some(true),
            custom_domain_id: Some(domain.id),
            page_id: Some(page.id),
        };
        service
            .publish_page(&alice_actor, alice_owner, settings("Plan"))
            .await
            .unwrap();
        let unchecked = service
            .verify_custom_domain(&alice_actor, alice_owner, domain.id, &DnsOutage)
            .await
            .unwrap();
        assert!(!unchecked.verified);
        let saved = service
            .get_public_domain_page("notes.alice.example", "plan-2027")
            .await
            .unwrap()
            .page;
        assert_eq!(saved.title, "Plan");
        assert_eq!(saved.content_snapshot.as_deref(), Some("# Plan 2027"));

        // Unpublishing immediately revokes both profile listing and direct/domain routes.
        service
            .unpublish_page(&alice_actor, alice_owner, "plan-2027")
            .await
            .unwrap();
        // Editing an unpublished page does not publish it again, and only the
        // owner's own pages can be edited.
        let unknown = PublishPageInput {
            page_id: Some(Uuid::now_v7()),
            ..settings("Plan")
        };
        assert_eq!(
            service
                .publish_page(&alice_actor, alice_owner, unknown)
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );
        service
            .publish_page(&alice_actor, alice_owner, settings("Plan"))
            .await
            .unwrap();
        assert_eq!(
            service
                .get_public_page("alice", "plan-2027")
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );
        assert_eq!(
            service
                .get_public_domain_page("notes.alice.example", "plan-2027")
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );
        assert!(
            service
                .get_public_profile("alice")
                .await
                .unwrap()
                .pages
                .is_empty()
        );

        // Deleting domain unbinds it and makes domain lookup 404.
        service
            .delete_custom_domain(&alice_actor, alice_owner, domain.id)
            .await
            .unwrap();
        assert_eq!(
            service
                .get_public_domain("notes.alice.example")
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );

        // Hiding profile revokes unlisted-demo immediately.
        let current = store
            .get_profile_by_owner(alice_owner)
            .await
            .unwrap()
            .unwrap();
        service
            .update_public_profile(
                &alice_actor,
                alice_owner,
                UpdatePublicProfileInput {
                    expected_version: current.version,
                    visibility: Some(ProfileVisibility::Private),
                    ..Default::default()
                },
            )
            .await
            .unwrap();
        assert_eq!(
            service
                .get_public_page("alice", "unlisted-demo")
                .await
                .unwrap_err(),
            PublicProfileError::NotFound
        );
    }
}
