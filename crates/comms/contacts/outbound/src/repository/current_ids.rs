use rootcause::Report;
use rox_user_id::user_id::RoxUserIdStr;
use sqlx::PgPool;
use std::collections::HashMap;

#[cfg(test)]
mod test;

/// `ids` as their accounts are known now, in order and without repeats.
///
/// An address, a mailbox contact or an older client names a person by an id
/// built from their address. Where the account of that address has another id,
/// this is that id; every other id stays as it is.
#[tracing::instrument(
    name = "contacts.current_ids.read",
    skip_all,
    fields(requested = ids.len() as i64, replaced = tracing::field::Empty),
    err
)]
pub(super) async fn current_ids(
    db: &PgPool,
    ids: &[RoxUserIdStr<'static>],
) -> Result<Vec<RoxUserIdStr<'static>>, Report> {
    if ids.is_empty() {
        return Ok(Vec::new());
    }
    let requested: Vec<&str> = ids.iter().map(|id| id.as_ref()).collect();
    let replaced: HashMap<String, String> =
        sqlx::query_file!("src/repository/current_ids.sql", &requested as &[&str],)
            .fetch_all(db)
            .await?
            .into_iter()
            .map(|row| (row.requested, row.current))
            .collect();
    tracing::Span::current().record("replaced", replaced.len() as i64);
    let mut current: Vec<RoxUserIdStr<'static>> = Vec::with_capacity(ids.len());
    let mut seen = std::collections::HashSet::with_capacity(ids.len());
    for id in ids {
        let id = match replaced.get(id.as_ref()) {
            Some(account) => RoxUserIdStr::try_from(account.clone())?,
            None => id.clone(),
        };
        if seen.insert(id.clone()) {
            current.push(id);
        }
    }
    Ok(current)
}
