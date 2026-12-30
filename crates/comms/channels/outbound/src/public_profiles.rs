//! PostgreSQL store adapter for RX-07 public profiles and published channels.

use channels_core::public_profiles::*;
use chrono::{DateTime, Utc};
use serde::Deserialize;
use sqlx::postgres::PgRow;
use sqlx::{PgPool, Row as _};
use uuid::Uuid;

#[cfg(test)]
mod test;

/// PostgreSQL adapter backed by `handles`, `public_profiles`,
/// `published_channels`, and `channel_subscriptions`.
///
/// Uses runtime `sqlx::query` calls so offline `.sqlx` caches are untouched,
/// and never queries internal channel history, attachments, or private tables.
#[derive(Clone, Debug)]
pub struct PgPublicProfileStore {
    pool: PgPool,
}

impl PgPublicProfileStore {
    /// Wraps a PostgreSQL connection pool.
    pub fn new(pool: PgPool) -> Self {
        Self { pool }
    }
}

fn map_sqlx_err(err: sqlx::Error) -> PublicProfileError {
    PublicProfileError::Storage(err.to_string())
}

/// A profile link as stored: account settings keep the bare URL, the profile
/// API keeps a label beside it.
#[derive(Deserialize)]
#[serde(untagged)]
enum StoredLink {
    Url(String),
    Labeled(PublicProfileLink),
}

/// Reads a stored `public_profiles.links` array. A bare URL is labelled with
/// its host. Unreadable JSON gives no links.
fn parse_stored_links(json: &str) -> Vec<PublicProfileLink> {
    let stored: Vec<StoredLink> = serde_json::from_str(json).unwrap_or_default();
    stored
        .into_iter()
        .map(|link| match link {
            StoredLink::Labeled(link) => link,
            StoredLink::Url(url) => PublicProfileLink {
                label: link_host(&url).to_owned(),
                url,
            },
        })
        .collect()
}

fn link_host(url: &str) -> &str {
    let rest = url.split_once("://").map_or(url, |(_, rest)| rest);
    let authority = rest.split(['/', '\\', '?', '#']).next().unwrap_or(rest);
    // `https://rox.one@evil.example` opens evil.example.
    let host = authority.rsplit('@').next().unwrap_or(authority);
    host.strip_prefix("www.").unwrap_or(host)
}

fn row_to_profile(row: &PgRow) -> Result<PublicProfileRecord, PublicProfileError> {
    let owner_kind_str: String = row.try_get("owner_kind").map_err(map_sqlx_err)?;
    let owner_id: Uuid = row.try_get("owner_id").map_err(map_sqlx_err)?;
    let visibility_str: String = row.try_get("visibility").map_err(map_sqlx_err)?;
    let display_name: Option<String> = row.try_get("display_name").map_err(map_sqlx_err)?;
    let bio: Option<String> = row.try_get("bio").map_err(map_sqlx_err)?;
    let avatar_public_url: Option<String> =
        row.try_get("avatar_public_url").map_err(map_sqlx_err)?;
    let links_json: String = row.try_get("links_json").map_err(map_sqlx_err)?;
    let links = parse_stored_links(&links_json);
    let show_rox_email: bool = row.try_get("show_rox_email").map_err(map_sqlx_err)?;
    let allow_indexing: bool = row.try_get("allow_indexing").map_err(map_sqlx_err)?;
    let dm_policy_str: String = row.try_get("dm_policy").map_err(map_sqlx_err)?;
    let version: i64 = row.try_get("version").map_err(map_sqlx_err)?;
    let updated_at: DateTime<Utc> = row.try_get("updated_at").map_err(map_sqlx_err)?;

    Ok(PublicProfileRecord {
        owner: ProfileOwner {
            kind: ProfileOwnerKind::parse(&owner_kind_str)?,
            id: owner_id,
        },
        visibility: ProfileVisibility::parse(&visibility_str)?,
        display_name,
        bio,
        avatar_public_url,
        links,
        show_rox_email,
        allow_indexing,
        dm_policy: DmPolicy::parse(&dm_policy_str)?,
        version,
        updated_at,
    })
}

fn row_to_published_channel(row: &PgRow) -> Result<PublishedChannelRecord, PublicProfileError> {
    let id: Uuid = row.try_get("id").map_err(map_sqlx_err)?;
    let owner_kind_str: String = row.try_get("owner_kind").map_err(map_sqlx_err)?;
    let owner_id: Uuid = row.try_get("owner_id").map_err(map_sqlx_err)?;
    let channel_id: Uuid = row.try_get("channel_id").map_err(map_sqlx_err)?;
    let slug: String = row.try_get("slug").map_err(map_sqlx_err)?;
    let title: String = row.try_get("title").map_err(map_sqlx_err)?;
    let description: Option<String> = row.try_get("description").map_err(map_sqlx_err)?;
    let published_at: Option<DateTime<Utc>> = row.try_get("published_at").map_err(map_sqlx_err)?;
    let unpublished_at: Option<DateTime<Utc>> =
        row.try_get("unpublished_at").map_err(map_sqlx_err)?;
    let policy_str: String = row.try_get("subscription_policy").map_err(map_sqlx_err)?;
    let created_at: DateTime<Utc> = row.try_get("created_at").map_err(map_sqlx_err)?;

    Ok(PublishedChannelRecord {
        id,
        owner: ProfileOwner {
            kind: ProfileOwnerKind::parse(&owner_kind_str)?,
            id: owner_id,
        },
        channel_id,
        slug,
        title,
        description,
        published_at,
        unpublished_at,
        subscription_policy: ChannelSubscriptionPolicy::parse(&policy_str)?,
        created_at,
    })
}

fn row_to_subscription(row: &PgRow) -> Result<ChannelSubscriptionRecord, PublicProfileError> {
    Ok(ChannelSubscriptionRecord {
        account_id: row.try_get("account_id").map_err(map_sqlx_err)?,
        published_channel_id: row.try_get("published_channel_id").map_err(map_sqlx_err)?,
        notifications_enabled: row.try_get("notifications_enabled").map_err(map_sqlx_err)?,
        read_cursor: row.try_get("read_cursor").map_err(map_sqlx_err)?,
        created_at: row.try_get("created_at").map_err(map_sqlx_err)?,
    })
}

fn row_to_published_page(row: &PgRow) -> Result<PublishedPageRecord, PublicProfileError> {
    let owner_kind_str: String = row.try_get("owner_kind").map_err(map_sqlx_err)?;
    let owner_id: Uuid = row.try_get("owner_id").map_err(map_sqlx_err)?;
    Ok(PublishedPageRecord {
        id: row.try_get("id").map_err(map_sqlx_err)?,
        owner: ProfileOwner {
            kind: ProfileOwnerKind::parse(&owner_kind_str)?,
            id: owner_id,
        },
        entity_id: row.try_get("entity_id").map_err(map_sqlx_err)?,
        entity_kind: row.try_get("entity_kind").map_err(map_sqlx_err)?,
        slug: row.try_get("slug").map_err(map_sqlx_err)?,
        custom_title: row.try_get("custom_title").map_err(map_sqlx_err)?,
        description: row.try_get("description").map_err(map_sqlx_err)?,
        content_snapshot: row.try_get("content_snapshot").map_err(map_sqlx_err)?,
        show_on_profile: row.try_get("show_on_profile").map_err(map_sqlx_err)?,
        custom_domain_id: row.try_get("custom_domain_id").map_err(map_sqlx_err)?,
        published_at: row.try_get("published_at").map_err(map_sqlx_err)?,
        unpublished_at: row.try_get("unpublished_at").map_err(map_sqlx_err)?,
        created_at: row.try_get("created_at").map_err(map_sqlx_err)?,
        updated_at: row.try_get("updated_at").map_err(map_sqlx_err)?,
    })
}

fn row_to_custom_domain(row: &PgRow) -> Result<CustomDomainRecord, PublicProfileError> {
    let owner_kind_str: String = row.try_get("owner_kind").map_err(map_sqlx_err)?;
    let owner_id: Uuid = row.try_get("owner_id").map_err(map_sqlx_err)?;
    let status_str: String = row.try_get("status").map_err(map_sqlx_err)?;
    Ok(CustomDomainRecord {
        id: row.try_get("id").map_err(map_sqlx_err)?,
        owner: ProfileOwner {
            kind: ProfileOwnerKind::parse(&owner_kind_str)?,
            id: owner_id,
        },
        hostname: row.try_get("hostname").map_err(map_sqlx_err)?,
        verification_token: row.try_get("verification_token").map_err(map_sqlx_err)?,
        status: CustomDomainStatus::parse(&status_str)?,
        root_page_slug: row.try_get("root_page_slug").map_err(map_sqlx_err)?,
        verified_at: row.try_get("verified_at").map_err(map_sqlx_err)?,
        created_at: row.try_get("created_at").map_err(map_sqlx_err)?,
        updated_at: row.try_get("updated_at").map_err(map_sqlx_err)?,
    })
}

impl PublicProfileStore for PgPublicProfileStore {
    fn resolve_active_handle<'a>(
        &'a self,
        handle: &'a str,
    ) -> StoreFuture<'a, Option<ActiveHandleBinding>> {
        Box::pin(async move {
            let row = sqlx::query(
                "SELECT normalized, owner_kind, COALESCE(account_id, team_id) AS owner_id \
                 FROM handles \
                 WHERE normalized = $1 \
                   AND state = 'active' \
                   AND owner_kind IN ('account', 'team') \
                   AND COALESCE(account_id, team_id) IS NOT NULL \
                 LIMIT 1",
            )
            .bind(handle)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;

            match row {
                Some(row) => {
                    let normalized: String = row.try_get("normalized").map_err(map_sqlx_err)?;
                    let owner_kind: String = row.try_get("owner_kind").map_err(map_sqlx_err)?;
                    let owner_id: Uuid = row.try_get("owner_id").map_err(map_sqlx_err)?;
                    Ok(Some(ActiveHandleBinding {
                        handle: normalized,
                        owner: ProfileOwner {
                            kind: ProfileOwnerKind::parse(&owner_kind)?,
                            id: owner_id,
                        },
                    }))
                }
                None => Ok(None),
            }
        })
    }

    fn find_active_handle_by_owner<'a>(
        &'a self,
        owner: ProfileOwner,
    ) -> StoreFuture<'a, Option<String>> {
        Box::pin(async move {
            let sql = match owner.kind {
                ProfileOwnerKind::Account => {
                    "SELECT normalized FROM handles \
                     WHERE state = 'active' AND owner_kind = 'account' AND account_id = $1 \
                     LIMIT 1"
                }
                ProfileOwnerKind::Team => {
                    "SELECT normalized FROM handles \
                     WHERE state = 'active' AND owner_kind = 'team' AND team_id = $1 \
                     LIMIT 1"
                }
            };
            let row = sqlx::query(sql)
                .bind(owner.id)
                .fetch_optional(&self.pool)
                .await
                .map_err(map_sqlx_err)?;
            match row {
                Some(row) => Ok(Some(row.try_get("normalized").map_err(map_sqlx_err)?)),
                None => Ok(None),
            }
        })
    }

    fn get_profile_by_owner<'a>(
        &'a self,
        owner: ProfileOwner,
    ) -> StoreFuture<'a, Option<PublicProfileRecord>> {
        Box::pin(async move {
            let row = sqlx::query(
                "SELECT owner_kind, owner_id, visibility, display_name, bio, \
                        avatar_public_url, links::text AS links_json, show_rox_email, \
                        allow_indexing, dm_policy, version, updated_at \
                 FROM public_profiles \
                 WHERE owner_kind = $1 AND owner_id = $2",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;

            row.as_ref().map(row_to_profile).transpose()
        })
    }

    fn save_profile_with_version<'a>(
        &'a self,
        mut record: PublicProfileRecord,
        expected_version: i64,
    ) -> StoreFuture<'a, PublicProfileRecord> {
        Box::pin(async move {
            let links_json = serde_json::to_string(&record.links)
                .map_err(|err| PublicProfileError::Storage(err.to_string()))?;
            let mut tx = self.pool.begin().await.map_err(map_sqlx_err)?;

            let new_version: Option<i64> = if expected_version == 0 {
                let row = sqlx::query(
                    "INSERT INTO public_profiles ( \
                         owner_kind, owner_id, visibility, display_name, bio, \
                         avatar_public_url, links, show_rox_email, allow_indexing, \
                         dm_policy, version, updated_at \
                     ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, 1, $11) \
                     ON CONFLICT (owner_kind, owner_id) DO NOTHING \
                     RETURNING version",
                )
                .bind(record.owner.kind.as_str())
                .bind(record.owner.id)
                .bind(record.visibility.as_str())
                .bind(&record.display_name)
                .bind(&record.bio)
                .bind(&record.avatar_public_url)
                .bind(&links_json)
                .bind(record.show_rox_email)
                .bind(record.allow_indexing)
                .bind(record.dm_policy.as_str())
                .bind(record.updated_at)
                .fetch_optional(&mut *tx)
                .await
                .map_err(map_sqlx_err)?;
                match row {
                    Some(r) => Some(r.try_get("version").map_err(map_sqlx_err)?),
                    None => None,
                }
            } else {
                let row = sqlx::query(
                    "UPDATE public_profiles \
                     SET visibility = $3, \
                         display_name = $4, \
                         bio = $5, \
                         avatar_public_url = $6, \
                         links = $7::jsonb, \
                         show_rox_email = $8, \
                         allow_indexing = $9, \
                         dm_policy = $10, \
                         version = version + 1, \
                         updated_at = $11 \
                     WHERE owner_kind = $1 AND owner_id = $2 AND version = $12 \
                     RETURNING version",
                )
                .bind(record.owner.kind.as_str())
                .bind(record.owner.id)
                .bind(record.visibility.as_str())
                .bind(&record.display_name)
                .bind(&record.bio)
                .bind(&record.avatar_public_url)
                .bind(&links_json)
                .bind(record.show_rox_email)
                .bind(record.allow_indexing)
                .bind(record.dm_policy.as_str())
                .bind(record.updated_at)
                .bind(expected_version)
                .fetch_optional(&mut *tx)
                .await
                .map_err(map_sqlx_err)?;
                match row {
                    Some(r) => Some(r.try_get("version").map_err(map_sqlx_err)?),
                    None => None,
                }
            };

            let Some(version) = new_version else {
                let actual_row = sqlx::query(
                    "SELECT version FROM public_profiles \
                     WHERE owner_kind = $1 AND owner_id = $2",
                )
                .bind(record.owner.kind.as_str())
                .bind(record.owner.id)
                .fetch_optional(&mut *tx)
                .await
                .map_err(map_sqlx_err)?;
                let actual = match actual_row {
                    Some(r) => r.try_get::<i64, _>("version").map_err(map_sqlx_err)?,
                    None => 0,
                };
                tx.rollback().await.map_err(map_sqlx_err)?;
                return Err(PublicProfileError::VersionConflict {
                    expected: expected_version,
                    actual,
                });
            };

            tx.commit().await.map_err(map_sqlx_err)?;
            record.version = version;
            Ok(record)
        })
    }

    fn list_active_published_channels<'a>(
        &'a self,
        owner: ProfileOwner,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Vec<PublishedChannelRecord>> {
        Box::pin(async move {
            let rows = sqlx::query(
                "SELECT id, owner_kind, owner_id, channel_id, slug, title, description, \
                        published_at, unpublished_at, subscription_policy, created_at \
                 FROM published_channels \
                 WHERE owner_kind = $1 \
                   AND owner_id = $2 \
                   AND published_at IS NOT NULL \
                   AND published_at <= $3 \
                   AND unpublished_at IS NULL \
                 ORDER BY published_at DESC, slug ASC \
                 LIMIT 50",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(now)
            .fetch_all(&self.pool)
            .await
            .map_err(map_sqlx_err)?;

            rows.iter().map(row_to_published_channel).collect()
        })
    }

    fn get_active_published_channel_by_slug<'a>(
        &'a self,
        owner: ProfileOwner,
        slug: &'a str,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Option<PublishedChannelRecord>> {
        Box::pin(async move {
            let row = sqlx::query(
                "SELECT id, owner_kind, owner_id, channel_id, slug, title, description, \
                        published_at, unpublished_at, subscription_policy, created_at \
                 FROM published_channels \
                 WHERE owner_kind = $1 \
                   AND owner_id = $2 \
                   AND slug = $3 \
                   AND published_at IS NOT NULL \
                   AND published_at <= $4 \
                   AND unpublished_at IS NULL \
                 LIMIT 1",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(slug)
            .bind(now)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;

            row.as_ref().map(row_to_published_channel).transpose()
        })
    }

    fn get_published_channel_by_id<'a>(
        &'a self,
        published_channel_id: Uuid,
    ) -> StoreFuture<'a, Option<PublishedChannelRecord>> {
        Box::pin(async move {
            let row = sqlx::query(
                "SELECT id, owner_kind, owner_id, channel_id, slug, title, description, \
                        published_at, unpublished_at, subscription_policy, created_at \
                 FROM published_channels \
                 WHERE id = $1",
            )
            .bind(published_channel_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;

            row.as_ref().map(row_to_published_channel).transpose()
        })
    }

    fn publish_channel<'a>(
        &'a self,
        record: PublishedChannelRecord,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, ChannelPublicationOutcome> {
        Box::pin(async move {
            let mut tx = self.pool.begin().await.map_err(map_sqlx_err)?;

            let channel_row = sqlx::query(
                "INSERT INTO published_channels ( \
                     id, owner_kind, owner_id, channel_id, slug, title, description, \
                     published_at, unpublished_at, subscription_policy, created_at \
                 ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NULL, $9, $10) \
                 ON CONFLICT (owner_kind, owner_id, slug) DO UPDATE \
                 SET channel_id = EXCLUDED.channel_id, \
                     title = EXCLUDED.title, \
                     description = EXCLUDED.description, \
                     published_at = EXCLUDED.published_at, \
                     unpublished_at = NULL, \
                     subscription_policy = EXCLUDED.subscription_policy \
                 RETURNING id, owner_kind, owner_id, channel_id, slug, title, description, \
                           published_at, unpublished_at, subscription_policy, created_at",
            )
            .bind(record.id)
            .bind(record.owner.kind.as_str())
            .bind(record.owner.id)
            .bind(record.channel_id)
            .bind(&record.slug)
            .bind(&record.title)
            .bind(&record.description)
            .bind(now)
            .bind(record.subscription_policy.as_str())
            .bind(record.created_at)
            .fetch_one(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;

            let channel = row_to_published_channel(&channel_row)?;

            let version_row = sqlx::query(
                "INSERT INTO public_profiles (owner_kind, owner_id, version, updated_at) \
                 VALUES ($1, $2, 1, $3) \
                 ON CONFLICT (owner_kind, owner_id) DO UPDATE \
                 SET version = public_profiles.version + 1, \
                     updated_at = EXCLUDED.updated_at \
                 RETURNING version",
            )
            .bind(record.owner.kind.as_str())
            .bind(record.owner.id)
            .bind(now)
            .fetch_one(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;

            let profile_version: i64 = version_row.try_get("version").map_err(map_sqlx_err)?;

            tx.commit().await.map_err(map_sqlx_err)?;
            Ok(ChannelPublicationOutcome {
                channel,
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
            let mut tx = self.pool.begin().await.map_err(map_sqlx_err)?;

            let channel_row = sqlx::query(
                "UPDATE published_channels \
                 SET unpublished_at = $4 \
                 WHERE owner_kind = $1 \
                   AND owner_id = $2 \
                   AND slug = $3 \
                   AND published_at IS NOT NULL \
                   AND unpublished_at IS NULL \
                 RETURNING id, owner_kind, owner_id, channel_id, slug, title, description, \
                           published_at, unpublished_at, subscription_policy, created_at",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(slug)
            .bind(now)
            .fetch_optional(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;

            let Some(channel_row) = channel_row else {
                tx.rollback().await.map_err(map_sqlx_err)?;
                return Err(PublicProfileError::NotFound);
            };
            let channel = row_to_published_channel(&channel_row)?;

            let version_row = sqlx::query(
                "INSERT INTO public_profiles (owner_kind, owner_id, version, updated_at) \
                 VALUES ($1, $2, 1, $3) \
                 ON CONFLICT (owner_kind, owner_id) DO UPDATE \
                 SET version = public_profiles.version + 1, \
                     updated_at = EXCLUDED.updated_at \
                 RETURNING version",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(now)
            .fetch_one(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;

            let profile_version: i64 = version_row.try_get("version").map_err(map_sqlx_err)?;

            tx.commit().await.map_err(map_sqlx_err)?;
            Ok(ChannelPublicationOutcome {
                channel,
                profile_version,
            })
        })
    }

    fn list_active_published_posts<'a>(
        &'a self,
        _published_channel_id: Uuid,
        _now: DateTime<Utc>,
    ) -> StoreFuture<'a, Vec<PublishedChannelPostRecord>> {
        // Never read internal channel_message or attachment tables; public
        // posts come only from an explicit published-posts store once migrated.
        Box::pin(async { Ok(Vec::new()) })
    }

    fn publish_channel_post<'a>(
        &'a self,
        owner: ProfileOwner,
        _post: PublishedChannelPostRecord,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, i64> {
        Box::pin(async move {
            let row = sqlx::query(
                "INSERT INTO public_profiles (owner_kind, owner_id, version, updated_at) \
                 VALUES ($1, $2, 1, $3) \
                 ON CONFLICT (owner_kind, owner_id) DO UPDATE \
                 SET version = public_profiles.version + 1, \
                     updated_at = EXCLUDED.updated_at \
                 RETURNING version",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(now)
            .fetch_one(&self.pool)
            .await
            .map_err(map_sqlx_err)?;

            row.try_get("version").map_err(map_sqlx_err)
        })
    }

    fn upsert_subscription<'a>(
        &'a self,
        account_id: Uuid,
        published_channel_id: Uuid,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, ChannelSubscriptionRecord> {
        Box::pin(async move {
            sqlx::query(
                "INSERT INTO channel_subscriptions ( \
                     account_id, published_channel_id, notifications_enabled, created_at \
                 ) VALUES ($1, $2, TRUE, $3) \
                 ON CONFLICT (account_id, published_channel_id) DO NOTHING",
            )
            .bind(account_id)
            .bind(published_channel_id)
            .bind(now)
            .execute(&self.pool)
            .await
            .map_err(map_sqlx_err)?;

            let row = sqlx::query(
                "SELECT account_id, published_channel_id, notifications_enabled, \
                        read_cursor, created_at \
                 FROM channel_subscriptions \
                 WHERE account_id = $1 AND published_channel_id = $2",
            )
            .bind(account_id)
            .bind(published_channel_id)
            .fetch_one(&self.pool)
            .await
            .map_err(map_sqlx_err)?;

            row_to_subscription(&row)
        })
    }

    fn delete_subscription<'a>(
        &'a self,
        account_id: Uuid,
        published_channel_id: Uuid,
    ) -> StoreFuture<'a, bool> {
        Box::pin(async move {
            let result = sqlx::query(
                "DELETE FROM channel_subscriptions \
                 WHERE account_id = $1 AND published_channel_id = $2",
            )
            .bind(account_id)
            .bind(published_channel_id)
            .execute(&self.pool)
            .await
            .map_err(map_sqlx_err)?;
            Ok(result.rows_affected() > 0)
        })
    }

    fn get_subscription<'a>(
        &'a self,
        account_id: Uuid,
        published_channel_id: Uuid,
    ) -> StoreFuture<'a, Option<ChannelSubscriptionRecord>> {
        Box::pin(async move {
            let row = sqlx::query(
                "SELECT account_id, published_channel_id, notifications_enabled, \
                        read_cursor, created_at \
                 FROM channel_subscriptions \
                 WHERE account_id = $1 AND published_channel_id = $2",
            )
            .bind(account_id)
            .bind(published_channel_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;

            row.as_ref().map(row_to_subscription).transpose()
        })
    }

    fn list_subscriptions<'a>(
        &'a self,
        account_id: Uuid,
    ) -> StoreFuture<'a, Vec<ChannelSubscriptionRecord>> {
        Box::pin(async move {
            let rows = sqlx::query(
                "SELECT account_id, published_channel_id, notifications_enabled, \
                        read_cursor, created_at \
                 FROM channel_subscriptions \
                 WHERE account_id = $1 \
                 ORDER BY created_at DESC \
                 LIMIT 200",
            )
            .bind(account_id)
            .fetch_all(&self.pool)
            .await
            .map_err(map_sqlx_err)?;

            rows.iter().map(row_to_subscription).collect()
        })
    }

    fn update_subscription<'a>(
        &'a self,
        account_id: Uuid,
        published_channel_id: Uuid,
        input: UpdateSubscriptionInput,
    ) -> StoreFuture<'a, ChannelSubscriptionRecord> {
        Box::pin(async move {
            let row = sqlx::query(
                "UPDATE channel_subscriptions \
                 SET notifications_enabled = COALESCE($3, notifications_enabled), \
                     read_cursor = COALESCE($4, read_cursor) \
                 WHERE account_id = $1 AND published_channel_id = $2 \
                 RETURNING account_id, published_channel_id, notifications_enabled, \
                           read_cursor, created_at",
            )
            .bind(account_id)
            .bind(published_channel_id)
            .bind(input.notifications_enabled)
            .bind(input.read_cursor)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;

            let row = row.ok_or(PublicProfileError::NotFound)?;
            row_to_subscription(&row)
        })
    }

    fn record_audit_event<'a>(&'a self, event: ProfileAuditEvent) -> StoreFuture<'a, ()> {
        Box::pin(async move {
            tracing::info!(
                owner_kind = event.owner.kind.as_str(),
                owner_id = %event.owner.id,
                actor_account_id = %event.actor_account_id,
                action = ?event.action,
                profile_version = event.profile_version,
                channel_slug = ?event.channel_slug,
                "public profile audit event"
            );
            Ok(())
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive account_blocks table"
    )]
    fn is_account_blocked_either_way<'a>(
        &'a self,
        account_a: Uuid,
        account_b: Uuid,
    ) -> StoreFuture<'a, bool> {
        Box::pin(async move {
            let blocked: bool = sqlx::query_scalar(
                "SELECT EXISTS( \
                     SELECT 1 FROM account_blocks \
                     WHERE (blocker_account_id = $1 AND blocked_account_id = $2) \
                        OR (blocker_account_id = $2 AND blocked_account_id = $1) \
                 )",
            )
            .bind(account_a)
            .bind(account_b)
            .fetch_one(&self.pool)
            .await
            .map_err(map_sqlx_err)?;
            Ok(blocked)
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive published_pages table"
    )]
    fn list_profile_published_pages<'a>(
        &'a self,
        owner: ProfileOwner,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Vec<PublishedPageRecord>> {
        Box::pin(async move {
            let mut tx = self.pool.begin().await.map_err(map_sqlx_err)?;
            sqlx::query("SET LOCAL statement_timeout = '5s'")
                .execute(&mut *tx)
                .await
                .map_err(map_sqlx_err)?;
            let rows = sqlx::query(
                "SELECT id, owner_kind, owner_id, entity_id, entity_kind, slug, custom_title, \
                        description, content_snapshot, show_on_profile, custom_domain_id, \
                        published_at, unpublished_at, created_at, updated_at \
                 FROM published_pages \
                 WHERE owner_kind = $1 \
                   AND owner_id = $2 \
                   AND published_at IS NOT NULL \
                   AND published_at <= $3 \
                   AND unpublished_at IS NULL \
                   AND show_on_profile = TRUE \
                 ORDER BY published_at DESC, slug ASC \
                 LIMIT 100",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(now)
            .fetch_all(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;
            tx.commit().await.map_err(map_sqlx_err)?;
            rows.iter().map(row_to_published_page).collect()
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive published_pages table"
    )]
    fn list_active_pages_by_domain<'a>(
        &'a self,
        domain_id: Uuid,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Vec<PublishedPageRecord>> {
        Box::pin(async move {
            let mut tx = self.pool.begin().await.map_err(map_sqlx_err)?;
            sqlx::query("SET LOCAL statement_timeout = '5s'")
                .execute(&mut *tx)
                .await
                .map_err(map_sqlx_err)?;
            let rows = sqlx::query(
                "SELECT id, owner_kind, owner_id, entity_id, entity_kind, slug, custom_title, \
                        description, content_snapshot, show_on_profile, custom_domain_id, \
                        published_at, unpublished_at, created_at, updated_at \
                 FROM published_pages \
                 WHERE custom_domain_id = $1 \
                   AND published_at IS NOT NULL \
                   AND published_at <= $2 \
                   AND unpublished_at IS NULL \
                 ORDER BY slug ASC \
                 LIMIT 100",
            )
            .bind(domain_id)
            .bind(now)
            .fetch_all(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;
            tx.commit().await.map_err(map_sqlx_err)?;
            rows.iter().map(row_to_published_page).collect()
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive published_pages table"
    )]
    fn list_owner_pages<'a>(
        &'a self,
        owner: ProfileOwner,
    ) -> StoreFuture<'a, Vec<PublishedPageRecord>> {
        Box::pin(async move {
            let mut tx = self.pool.begin().await.map_err(map_sqlx_err)?;
            sqlx::query("SET LOCAL statement_timeout = '5s'")
                .execute(&mut *tx)
                .await
                .map_err(map_sqlx_err)?;
            let rows = sqlx::query(
                "SELECT id, owner_kind, owner_id, entity_id, entity_kind, slug, custom_title, \
                        description, content_snapshot, show_on_profile, custom_domain_id, \
                        published_at, unpublished_at, created_at, updated_at \
                 FROM published_pages \
                 WHERE owner_kind = $1 \
                   AND owner_id = $2 \
                 ORDER BY slug ASC \
                 LIMIT 200",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .fetch_all(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;
            tx.commit().await.map_err(map_sqlx_err)?;
            rows.iter().map(row_to_published_page).collect()
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive published_pages table"
    )]
    fn get_owner_page_by_entity<'a>(
        &'a self,
        owner: ProfileOwner,
        entity_id: Uuid,
    ) -> StoreFuture<'a, Option<PublishedPageRecord>> {
        Box::pin(async move {
            let row = sqlx::query(
                "SELECT id, owner_kind, owner_id, entity_id, entity_kind, slug, custom_title, \
                        description, content_snapshot, show_on_profile, custom_domain_id, \
                        published_at, unpublished_at, created_at, updated_at \
                 FROM published_pages \
                 WHERE owner_kind = $1 \
                   AND owner_id = $2 \
                   AND entity_id = $3 \
                 LIMIT 1",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(entity_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;
            row.as_ref().map(row_to_published_page).transpose()
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive published_pages table"
    )]
    fn get_active_published_page_by_slug<'a>(
        &'a self,
        owner: ProfileOwner,
        slug: &'a str,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, Option<PublishedPageRecord>> {
        Box::pin(async move {
            let row = sqlx::query(
                "SELECT id, owner_kind, owner_id, entity_id, entity_kind, slug, custom_title, \
                        description, content_snapshot, show_on_profile, custom_domain_id, \
                        published_at, unpublished_at, created_at, updated_at \
                 FROM published_pages \
                 WHERE owner_kind = $1 \
                   AND owner_id = $2 \
                   AND slug = $3 \
                   AND published_at IS NOT NULL \
                   AND published_at <= $4 \
                   AND unpublished_at IS NULL \
                 LIMIT 1",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(slug)
            .bind(now)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;
            row.as_ref().map(row_to_published_page).transpose()
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive published_pages table"
    )]
    fn publish_page<'a>(
        &'a self,
        record: PublishedPageRecord,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, PagePublicationOutcome> {
        Box::pin(async move {
            let mut tx = self.pool.begin().await.map_err(map_sqlx_err)?;

            let existing_by_slug = sqlx::query(
                "SELECT id, entity_id FROM published_pages \
                 WHERE owner_kind = $1 AND owner_id = $2 AND slug = $3 \
                 LIMIT 1",
            )
            .bind(record.owner.kind.as_str())
            .bind(record.owner.id)
            .bind(&record.slug)
            .fetch_optional(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;

            let existing_page = sqlx::query(
                "SELECT id FROM published_pages \
                 WHERE owner_kind = $1 AND owner_id = $2 AND (id = $3 OR entity_id = $4) \
                 ORDER BY id = $3 DESC \
                 LIMIT 1",
            )
            .bind(record.owner.kind.as_str())
            .bind(record.owner.id)
            .bind(record.id)
            .bind(record.entity_id)
            .fetch_optional(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;

            let slug_row_id: Option<Uuid> = existing_by_slug
                .as_ref()
                .map(|r| r.try_get("id"))
                .transpose()
                .map_err(map_sqlx_err)?;
            let slug_entity_id: Option<Uuid> = existing_by_slug
                .as_ref()
                .map(|r| r.try_get::<Option<Uuid>, _>("entity_id"))
                .transpose()
                .map_err(map_sqlx_err)?
                .flatten();
            let page_row_id: Option<Uuid> = existing_page
                .as_ref()
                .map(|r| r.try_get("id"))
                .transpose()
                .map_err(map_sqlx_err)?;

            if let (Some(sid), Some(pid)) = (slug_row_id, page_row_id)
                && sid != pid
            {
                tx.rollback().await.map_err(map_sqlx_err)?;
                return Err(PublicProfileError::VersionConflict {
                    expected: 0,
                    actual: 1,
                });
            }
            if record.entity_id.is_some()
                && slug_entity_id.is_some()
                && slug_entity_id != record.entity_id
            {
                tx.rollback().await.map_err(map_sqlx_err)?;
                return Err(PublicProfileError::VersionConflict {
                    expected: 0,
                    actual: 1,
                });
            }

            let page_row = if let Some(existing_id) = page_row_id {
                sqlx::query(
                    "UPDATE published_pages \
                     SET entity_kind = $2, \
                         slug = $3, \
                         custom_title = $4, \
                         description = $5, \
                         content_snapshot = COALESCE($6, content_snapshot), \
                         show_on_profile = $7, \
                         custom_domain_id = $8, \
                         published_at = COALESCE($9, published_at), \
                         unpublished_at = CASE WHEN $9::timestamptz IS NULL THEN unpublished_at END, \
                         updated_at = $10 \
                     WHERE id = $1 \
                     RETURNING id, owner_kind, owner_id, entity_id, entity_kind, slug, custom_title, \
                               description, content_snapshot, show_on_profile, custom_domain_id, \
                               published_at, unpublished_at, created_at, updated_at",
                )
                .bind(existing_id)
                .bind(&record.entity_kind)
                .bind(&record.slug)
                .bind(&record.custom_title)
                .bind(&record.description)
                .bind(&record.content_snapshot)
                .bind(record.show_on_profile)
                .bind(record.custom_domain_id)
                .bind(record.published_at)
                .bind(now)
                .fetch_one(&mut *tx)
                .await
                .map_err(map_sqlx_err)?
            } else {
                sqlx::query(
                    "INSERT INTO published_pages ( \
                         id, owner_kind, owner_id, entity_id, entity_kind, slug, custom_title, \
                         description, content_snapshot, show_on_profile, custom_domain_id, \
                         published_at, unpublished_at, created_at, updated_at \
                     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, NULL, $13, $13) \
                     ON CONFLICT (owner_kind, owner_id, slug) DO UPDATE \
                     SET entity_id = EXCLUDED.entity_id, \
                         entity_kind = EXCLUDED.entity_kind, \
                         custom_title = EXCLUDED.custom_title, \
                         description = EXCLUDED.description, \
                         content_snapshot = COALESCE(EXCLUDED.content_snapshot, \
                             CASE WHEN published_pages.entity_id IS NOT DISTINCT FROM EXCLUDED.entity_id \
                                  THEN published_pages.content_snapshot END), \
                         show_on_profile = EXCLUDED.show_on_profile, \
                         custom_domain_id = EXCLUDED.custom_domain_id, \
                         published_at = EXCLUDED.published_at, \
                         unpublished_at = NULL, \
                         updated_at = EXCLUDED.updated_at \
                     RETURNING id, owner_kind, owner_id, entity_id, entity_kind, slug, custom_title, \
                               description, content_snapshot, show_on_profile, custom_domain_id, \
                               published_at, unpublished_at, created_at, updated_at",
                )
                .bind(record.id)
                .bind(record.owner.kind.as_str())
                .bind(record.owner.id)
                .bind(record.entity_id)
                .bind(&record.entity_kind)
                .bind(&record.slug)
                .bind(&record.custom_title)
                .bind(&record.description)
                .bind(&record.content_snapshot)
                .bind(record.show_on_profile)
                .bind(record.custom_domain_id)
                .bind(record.published_at)
                .bind(now)
                .fetch_one(&mut *tx)
                .await
                .map_err(map_sqlx_err)?
            };

            let page = row_to_published_page(&page_row)?;
            let version_row = sqlx::query(
                "INSERT INTO public_profiles (owner_kind, owner_id, version, updated_at) \
                 VALUES ($1, $2, 1, $3) \
                 ON CONFLICT (owner_kind, owner_id) DO UPDATE \
                 SET version = public_profiles.version + 1, \
                     updated_at = EXCLUDED.updated_at \
                 RETURNING version",
            )
            .bind(record.owner.kind.as_str())
            .bind(record.owner.id)
            .bind(now)
            .fetch_one(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;
            let profile_version: i64 = version_row.try_get("version").map_err(map_sqlx_err)?;

            tx.commit().await.map_err(map_sqlx_err)?;
            Ok(PagePublicationOutcome {
                page,
                profile_version,
            })
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive published_pages table"
    )]
    fn unpublish_page<'a>(
        &'a self,
        owner: ProfileOwner,
        slug: &'a str,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, PagePublicationOutcome> {
        Box::pin(async move {
            let mut tx = self.pool.begin().await.map_err(map_sqlx_err)?;
            let page_row = sqlx::query(
                "UPDATE published_pages \
                 SET unpublished_at = $4, updated_at = $4 \
                 WHERE owner_kind = $1 \
                   AND owner_id = $2 \
                   AND slug = $3 \
                   AND published_at IS NOT NULL \
                   AND unpublished_at IS NULL \
                 RETURNING id, owner_kind, owner_id, entity_id, entity_kind, slug, custom_title, \
                           description, content_snapshot, show_on_profile, custom_domain_id, \
                           published_at, unpublished_at, created_at, updated_at",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(slug)
            .bind(now)
            .fetch_optional(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;

            let Some(page_row) = page_row else {
                tx.rollback().await.map_err(map_sqlx_err)?;
                return Err(PublicProfileError::NotFound);
            };
            let page = row_to_published_page(&page_row)?;
            let version_row = sqlx::query(
                "INSERT INTO public_profiles (owner_kind, owner_id, version, updated_at) \
                 VALUES ($1, $2, 1, $3) \
                 ON CONFLICT (owner_kind, owner_id) DO UPDATE \
                 SET version = public_profiles.version + 1, \
                     updated_at = EXCLUDED.updated_at \
                 RETURNING version",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(now)
            .fetch_one(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;
            let profile_version: i64 = version_row.try_get("version").map_err(map_sqlx_err)?;

            tx.commit().await.map_err(map_sqlx_err)?;
            Ok(PagePublicationOutcome {
                page,
                profile_version,
            })
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive custom_publication_domains table"
    )]
    fn list_owner_custom_domains<'a>(
        &'a self,
        owner: ProfileOwner,
    ) -> StoreFuture<'a, Vec<CustomDomainRecord>> {
        Box::pin(async move {
            let mut tx = self.pool.begin().await.map_err(map_sqlx_err)?;
            sqlx::query("SET LOCAL statement_timeout = '5s'")
                .execute(&mut *tx)
                .await
                .map_err(map_sqlx_err)?;
            let rows = sqlx::query(
                "SELECT id, owner_kind, owner_id, hostname, verification_token, status, \
                        root_page_slug, verified_at, created_at, updated_at \
                 FROM custom_publication_domains \
                 WHERE owner_kind = $1 AND owner_id = $2 \
                 ORDER BY created_at DESC \
                 LIMIT 20",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .fetch_all(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;
            tx.commit().await.map_err(map_sqlx_err)?;
            rows.iter().map(row_to_custom_domain).collect()
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive custom_publication_domains table"
    )]
    fn get_custom_domain_by_id<'a>(
        &'a self,
        domain_id: Uuid,
    ) -> StoreFuture<'a, Option<CustomDomainRecord>> {
        Box::pin(async move {
            let row = sqlx::query(
                "SELECT id, owner_kind, owner_id, hostname, verification_token, status, \
                        root_page_slug, verified_at, created_at, updated_at \
                 FROM custom_publication_domains \
                 WHERE id = $1 \
                 LIMIT 1",
            )
            .bind(domain_id)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;
            row.as_ref().map(row_to_custom_domain).transpose()
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive custom_publication_domains table"
    )]
    fn get_verified_custom_domain<'a>(
        &'a self,
        hostname: &'a str,
    ) -> StoreFuture<'a, Option<CustomDomainRecord>> {
        Box::pin(async move {
            let row = sqlx::query(
                "SELECT id, owner_kind, owner_id, hostname, verification_token, status, \
                        root_page_slug, verified_at, created_at, updated_at \
                 FROM custom_publication_domains \
                 WHERE hostname = $1 AND status = 'verified' \
                 LIMIT 1",
            )
            .bind(hostname)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;
            row.as_ref().map(row_to_custom_domain).transpose()
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive custom_publication_domains table"
    )]
    fn create_custom_domain<'a>(
        &'a self,
        record: CustomDomainRecord,
    ) -> StoreFuture<'a, CustomDomainRecord> {
        Box::pin(async move {
            let row = sqlx::query(
                "INSERT INTO custom_publication_domains ( \
                     id, owner_kind, owner_id, hostname, verification_token, status, \
                     root_page_slug, verified_at, created_at, updated_at \
                 ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9) \
                 ON CONFLICT (owner_kind, owner_id, hostname) DO NOTHING \
                 RETURNING id, owner_kind, owner_id, hostname, verification_token, status, \
                           root_page_slug, verified_at, created_at, updated_at",
            )
            .bind(record.id)
            .bind(record.owner.kind.as_str())
            .bind(record.owner.id)
            .bind(&record.hostname)
            .bind(&record.verification_token)
            .bind(record.status.as_str())
            .bind(&record.root_page_slug)
            .bind(record.verified_at)
            .bind(record.created_at)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;
            let Some(row) = row else {
                return Err(PublicProfileError::VersionConflict {
                    expected: 0,
                    actual: 1,
                });
            };
            row_to_custom_domain(&row)
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive custom_publication_domains table"
    )]
    fn update_custom_domain_root_slug<'a>(
        &'a self,
        owner: ProfileOwner,
        domain_id: Uuid,
        root_page_slug: Option<String>,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, CustomDomainRecord> {
        Box::pin(async move {
            let row = sqlx::query(
                "UPDATE custom_publication_domains \
                 SET root_page_slug = $4, updated_at = $5 \
                 WHERE owner_kind = $1 AND owner_id = $2 AND id = $3 \
                 RETURNING id, owner_kind, owner_id, hostname, verification_token, status, \
                           root_page_slug, verified_at, created_at, updated_at",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(domain_id)
            .bind(root_page_slug)
            .bind(now)
            .fetch_optional(&self.pool)
            .await
            .map_err(map_sqlx_err)?;
            let row = row.ok_or(PublicProfileError::NotFound)?;
            row_to_custom_domain(&row)
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive custom_publication_domains table"
    )]
    fn set_custom_domain_status<'a>(
        &'a self,
        owner: ProfileOwner,
        domain_id: Uuid,
        status: CustomDomainStatus,
        verified_at: Option<DateTime<Utc>>,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, CustomDomainRecord> {
        Box::pin(async move {
            let mut tx = self.pool.begin().await.map_err(map_sqlx_err)?;
            if status == CustomDomainStatus::Verified {
                // Owners proving one hostname at the same time go in turn.
                sqlx::query(
                    "SELECT pg_advisory_xact_lock(hashtextextended(hostname, 0)) \
                     FROM custom_publication_domains \
                     WHERE owner_kind = $1 AND owner_id = $2 AND id = $3",
                )
                .bind(owner.kind.as_str())
                .bind(owner.id)
                .bind(domain_id)
                .execute(&mut *tx)
                .await
                .map_err(map_sqlx_err)?;
                sqlx::query(
                    "UPDATE custom_publication_domains AS other \
                     SET status = 'failed', verified_at = NULL, updated_at = $4, \
                         verification_token = 'rox-' || replace(gen_random_uuid()::text, '-', '') \
                     FROM custom_publication_domains AS claim \
                     WHERE claim.owner_kind = $1 AND claim.owner_id = $2 AND claim.id = $3 \
                       AND other.hostname = claim.hostname \
                       AND other.status = 'verified' \
                       AND other.id <> claim.id",
                )
                .bind(owner.kind.as_str())
                .bind(owner.id)
                .bind(domain_id)
                .bind(now)
                .execute(&mut *tx)
                .await
                .map_err(map_sqlx_err)?;
            }
            let row = sqlx::query(
                "UPDATE custom_publication_domains \
                 SET status = $4, verified_at = $5, updated_at = $6 \
                 WHERE owner_kind = $1 AND owner_id = $2 AND id = $3 \
                 RETURNING id, owner_kind, owner_id, hostname, verification_token, status, \
                           root_page_slug, verified_at, created_at, updated_at",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(domain_id)
            .bind(status.as_str())
            .bind(verified_at)
            .bind(now)
            .fetch_optional(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;
            let row = row.ok_or(PublicProfileError::NotFound)?;
            tx.commit().await.map_err(map_sqlx_err)?;
            row_to_custom_domain(&row)
        })
    }

    #[allow(
        clippy::disallowed_methods,
        reason = "runtime query for additive custom_publication_domains table"
    )]
    fn delete_custom_domain<'a>(
        &'a self,
        owner: ProfileOwner,
        domain_id: Uuid,
        now: DateTime<Utc>,
    ) -> StoreFuture<'a, bool> {
        Box::pin(async move {
            let mut tx = self.pool.begin().await.map_err(map_sqlx_err)?;
            let result = sqlx::query(
                "DELETE FROM custom_publication_domains \
                 WHERE owner_kind = $1 AND owner_id = $2 AND id = $3",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(domain_id)
            .execute(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;
            if result.rows_affected() == 0 {
                tx.rollback().await.map_err(map_sqlx_err)?;
                return Ok(false);
            }
            sqlx::query(
                "UPDATE published_pages \
                 SET custom_domain_id = NULL, updated_at = $4 \
                 WHERE owner_kind = $1 AND owner_id = $2 AND custom_domain_id = $3",
            )
            .bind(owner.kind.as_str())
            .bind(owner.id)
            .bind(domain_id)
            .bind(now)
            .execute(&mut *tx)
            .await
            .map_err(map_sqlx_err)?;
            tx.commit().await.map_err(map_sqlx_err)?;
            Ok(true)
        })
    }
}
