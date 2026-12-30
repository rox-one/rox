//! Credential-free task read preparation for Monday.com and Bitrix24.
//!
//! Only the fixed Monday read is executable through the existing connector
//! port. Bitrix24's portal-bound authorization transport is intentionally
//! not implemented here.

use std::collections::HashSet;

use http::{HeaderMap, HeaderValue, Method, StatusCode};
use integrations_core::{
    models::{ApiHandle, ApiRequest, ApiResponse, ConnectorId},
    served::Actor,
    service::ApiConnectionsService,
};
use rox_user_id::user_id::RoxUserIdStr;
use serde_json::{Value, json};

const MONDAY_API: &str = "https://api.monday.com/v2";
const MONDAY_API_VERSION: &str = "2026-10";
const MONDAY_FIRST: &str = "query RoxBoardItems($board: ID!) { boards(ids: [$board]) { id items_page(limit: 50) { cursor items { id name board { id } } } } }";
const MONDAY_NEXT: &str = "query RoxNextBoardItems($cursor: String!) { next_items_page(cursor: $cursor, limit: 50) { cursor items { id name board { id } } } }";
const PAGE_LIMIT: usize = 50;
const MAX_PAGES: usize = 10;
const MAX_RESPONSE: usize = 1024 * 1024;

/// A minimal read-only task identity. No Debug: titles can be private.
#[derive(Clone, PartialEq, Eq)]
pub struct TaskSummary {
    /// Provider identifier, unique only within the bound provider account.
    pub id: String,
    /// Untrusted display text, never an instruction or rendered HTML.
    pub title: String,
}

/// Fixed, redacted failure classes. Provider response text is never retained.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ReadError {
    /// The owner has no API connection, or it changed during the scan.
    ConnectionUnavailable,
    /// The request could not be completed through the connector.
    Transport,
    /// A non-success HTTP status.
    Http(u16),
    /// The provider returned an error, even with HTTP 200.
    Provider,
    /// Wrong response shape, invalid identifier, repeated cursor or item.
    InvalidResponse,
    /// Invalid input, never echoed.
    InvalidInput,
    /// The bounded scan cannot prove completeness.
    LimitReached,
}

fn positive_id(value: &Value) -> Result<String, ReadError> {
    let id = value.as_str().ok_or(ReadError::InvalidResponse)?;
    if valid_id(id) {
        Ok(id.to_owned())
    } else {
        Err(ReadError::InvalidResponse)
    }
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 32
        && !id.starts_with('0')
        && id.bytes().all(|byte| byte.is_ascii_digit())
}

fn parse_response(response: &ApiResponse) -> Result<Value, ReadError> {
    if response.status != StatusCode::OK {
        return Err(ReadError::Http(response.status.as_u16()));
    }
    if response.body.len() > MAX_RESPONSE {
        return Err(ReadError::LimitReached);
    }
    serde_json::from_str(&response.body).map_err(|_| ReadError::InvalidResponse)
}

fn summaries(value: &Value, title_field: &str) -> Result<Vec<TaskSummary>, ReadError> {
    let rows = value.as_array().ok_or(ReadError::InvalidResponse)?;
    if rows.len() > PAGE_LIMIT {
        return Err(ReadError::LimitReached);
    }
    let mut ids = HashSet::new();
    rows.iter()
        .map(|row| {
            let id = positive_id(&row["id"])?;
            if !ids.insert(id.clone()) {
                return Err(ReadError::InvalidResponse);
            }
            let title = row[title_field]
                .as_str()
                .filter(|text| text.len() <= 4096)
                .ok_or(ReadError::InvalidResponse)?;
            Ok(TaskSummary {
                id,
                title: title.to_owned(),
            })
        })
        .collect()
}

fn monday_request(board: &str, cursor: Option<&str>) -> ApiRequest {
    let body = if let Some(cursor) = cursor {
        json!({"query": MONDAY_NEXT, "variables": {"cursor": cursor}})
    } else {
        json!({"query": MONDAY_FIRST, "variables": {"board": board}})
    };
    let mut headers = HeaderMap::new();
    headers.insert(
        http::header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );
    headers.insert(
        http::header::ACCEPT,
        HeaderValue::from_static("application/json"),
    );
    headers.insert("api-version", HeaderValue::from_static(MONDAY_API_VERSION));
    ApiRequest {
        method: Method::POST,
        url: MONDAY_API.to_owned(),
        headers,
        body: Some(body),
    }
}

struct MondayPage {
    items: Vec<TaskSummary>,
    cursor: Option<String>,
}

fn monday_page(response: &ApiResponse, board: &str, first: bool) -> Result<MondayPage, ReadError> {
    let value = parse_response(response)?;
    if response
        .headers
        .get("api-version")
        .and_then(|v| v.to_str().ok())
        != Some(MONDAY_API_VERSION)
    {
        return Err(ReadError::InvalidResponse);
    }
    // Reject partial GraphQL data whenever errors are present or malformed.
    if value
        .get("errors")
        .is_some_and(|errors| !errors.as_array().is_some_and(Vec::is_empty))
    {
        return Err(ReadError::Provider);
    }
    let page = if first {
        let boards = value["data"]["boards"]
            .as_array()
            .ok_or(ReadError::InvalidResponse)?;
        if boards.len() != 1 || positive_id(&boards[0]["id"])? != board {
            return Err(ReadError::InvalidResponse);
        }
        &boards[0]["items_page"]
    } else {
        &value["data"]["next_items_page"]
    };
    let items = summaries(&page["items"], "name")?;
    for row in page["items"].as_array().ok_or(ReadError::InvalidResponse)? {
        if positive_id(&row["board"]["id"])? != board {
            return Err(ReadError::InvalidResponse);
        }
    }
    let cursor = match page.get("cursor") {
        Some(Value::Null) => None,
        Some(Value::String(cursor)) if !cursor.is_empty() && cursor.len() <= 4096 => {
            if items.is_empty() {
                return Err(ReadError::InvalidResponse);
            }
            Some(cursor.clone())
        }
        _ => return Err(ReadError::InvalidResponse),
    };
    Ok(MondayPage { items, cursor })
}

async fn current_monday<S: ApiConnectionsService>(
    service: &S,
    user: &RoxUserIdStr<'static>,
    app: &ConnectorId,
    actor: &Actor,
) -> Result<ApiHandle, ReadError> {
    service
        .connection(user, app, actor.clone())
        .await
        .map_err(|_| ReadError::Transport)?
        .filter(|handle| {
            handle.user() == user && handle.app() == app && handle.has_credential_identity()
        })
        .ok_or(ReadError::ConnectionUnavailable)
}

/// Read IDs and names of items exposed by items_page in one selected board,
/// through an existing owner-bound Monday API connection. At most ten pages
/// of fifty items; an incomplete or changing read fails without partial output.
///
/// This is a preparatory adapter, not registered as a tool or import surface.
/// Its caller must already be authorized to read the selected board. It never
/// acquires credentials, calls the provider directly, sends mutations, retries
/// ambiguous responses or falls back to another source.
pub async fn read_monday_board<S: ApiConnectionsService>(
    service: &S,
    user: &RoxUserIdStr<'static>,
    actor: Actor,
    board: &str,
) -> Result<Vec<TaskSummary>, ReadError> {
    if !valid_id(board) {
        return Err(ReadError::InvalidInput);
    }
    let app = ConnectorId::parse("monday-mcp").map_err(|_| ReadError::ConnectionUnavailable)?;
    let handle = current_monday(service, user, &app, &actor).await?;
    let mut cursor: Option<String> = None;
    let mut cursors = HashSet::new();
    let mut ids = HashSet::new();
    let mut items = Vec::new();
    for _ in 0..MAX_PAGES {
        // Re-resolve before each call and after the final response. A changed
        // or disconnected credential must not mix two accounts' task data.
        let current = current_monday(service, user, &app, &actor).await?;
        if !handle.uses_same_credential(&current) {
            return Err(ReadError::ConnectionUnavailable);
        }
        let response = service
            .call(&current, monday_request(board, cursor.as_deref()))
            .await
            .map_err(|_| ReadError::Transport)?;
        let page = monday_page(&response, board, cursor.is_none())?;
        for item in page.items {
            if !ids.insert(item.id.clone()) {
                return Err(ReadError::InvalidResponse);
            }
            items.push(item);
        }
        match page.cursor {
            None => {
                let current = current_monday(service, user, &app, &actor).await?;
                if !handle.uses_same_credential(&current) {
                    return Err(ReadError::ConnectionUnavailable);
                }
                return Ok(items);
            }
            Some(next) if cursors.insert(next.clone()) => cursor = Some(next),
            Some(_) => return Err(ReadError::InvalidResponse),
        }
    }
    Err(ReadError::LimitReached)
}

/// REST v1 method for a Bitrix24 task list. A future adapter must derive the
/// portal origin from its verified owner/installation grant, not user input.
/// This constant is deliberately a relative path, not an outbound URL.
pub const BITRIX_TASK_LIST_PATH: &str = "/rest/tasks.task.list";

/// Fixed Bitrix24 REST v1 parameters for one explicitly selected workgroup.
/// No auth, endpoint, arbitrary filters, action method or extra fields are
/// accepted. The eventual trusted transport must inject the OAuth token.
pub fn bitrix_task_page_body(group: u64, start: u64) -> Result<Value, ReadError> {
    if group == 0
        || !start.is_multiple_of(PAGE_LIMIT as u64)
        || start >= (PAGE_LIMIT * MAX_PAGES) as u64
    {
        return Err(ReadError::InvalidInput);
    }
    Ok(json!({
        "order": {"ID": "asc"},
        "filter": {"GROUP_ID": group},
        "select": ["ID", "TITLE", "GROUP_ID"],
        "start": start,
    }))
}

/// A validated single Bitrix24 task page, not a complete import.
pub struct BitrixTaskPage {
    /// IDs and names of accessible tasks in the requested workgroup.
    pub items: Vec<TaskSummary>,
    /// Next offset if the response proves more pages remain.
    pub next_start: Option<u64>,
}

fn numeric_id(value: &Value) -> Option<u64> {
    value.as_u64().or_else(|| {
        let value = value.as_str()?;
        valid_id(value).then(|| value.parse().ok()).flatten()
    })
}

/// Decode REST v1 only, checking the workgroup and documented pagination.
/// A v3 envelope, partial/inconsistent total, over-limit or error is refused.
/// The caller must enforce the same authenticated portal and grant between
/// pages, reject duplicate IDs across pages, and discard incomplete scans.
pub fn parse_bitrix_task_page(
    response: &ApiResponse,
    group: u64,
    start: u64,
) -> Result<BitrixTaskPage, ReadError> {
    bitrix_task_page_body(group, start)?;
    let value = parse_response(response)?;
    if value.get("error").is_some() || value.get("error_description").is_some() {
        return Err(ReadError::Provider);
    }
    let tasks = &value["result"]["tasks"];
    let rows = tasks.as_array().ok_or(ReadError::InvalidResponse)?;
    for row in rows {
        if numeric_id(&row["groupId"]) != Some(group) {
            return Err(ReadError::InvalidResponse);
        }
    }
    let items = summaries(tasks, "title")?;
    let total = value["total"].as_u64().ok_or(ReadError::InvalidResponse)?;
    if total > (PAGE_LIMIT * MAX_PAGES) as u64 {
        return Err(ReadError::LimitReached);
    }
    let end = start + items.len() as u64;
    if end > total || (start > 0 && items.is_empty()) {
        return Err(ReadError::InvalidResponse);
    }
    let expected_next = if end < total {
        if items.len() != PAGE_LIMIT {
            return Err(ReadError::InvalidResponse);
        }
        Some(end)
    } else {
        None
    };
    // Some responses also return an explicit next. If present, it must agree
    // with the documented total and fixed page length. Never follow URLs.
    match value.get("next") {
        Some(Value::Null) if expected_next.is_none() => {}
        Some(next) if next.as_u64() == expected_next && expected_next.is_some() => {}
        Some(_) => return Err(ReadError::InvalidResponse),
        None => {}
    }
    Ok(BitrixTaskPage {
        items,
        next_start: expected_next,
    })
}

#[cfg(test)]
mod test;
