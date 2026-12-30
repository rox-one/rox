use super::*;
use integration_catalog::fake::{FakeConnection, FakeConnectors};

#[path = "../../../test_support.rs"]
mod support;

const APP: &str = "monday-mcp";

fn actor() -> Actor {
    crate::connection::import_job("synthetic")
}

fn monday_answer(body: Value) -> ApiResponse {
    let mut response = support::ok(body);
    response
        .headers
        .insert("api-version", HeaderValue::from_static(MONDAY_API_VERSION));
    response
}

fn first(board: &str, item: &str, cursor: Option<&str>) -> ApiResponse {
    monday_answer(json!({"data":{"boards":[{"id":board,"items_page":{
        "cursor":cursor,"items":[{"id":item,"name":"Synthetic","board":{"id":board}}]
    }}]}}))
}

fn next(item: &str, cursor: Option<&str>) -> ApiResponse {
    monday_answer(json!({"data":{"next_items_page":{
        "cursor":cursor,"items":[{"id":item,"name":"Synthetic","board":{"id":"123"}}]
    }}}))
}

#[tokio::test]
async fn monday_fixed_reads_and_complete_cursor_scan() {
    // Opaque cursor is never interpolated into the query or used as a URL.
    let cursor = "abc\"} mutation { delete_item";
    let (fake, service) = support::connected(
        APP,
        vec![first("123", "11", Some(cursor)), next("12", None)],
    );
    let items = read_monday_board(service.as_ref(), &support::user(), actor(), "123")
        .await
        .unwrap();
    assert_eq!(
        items
            .iter()
            .map(|item| item.id.as_str())
            .collect::<Vec<_>>(),
        ["11", "12"]
    );
    let calls = fake.api_calls();
    assert_eq!(calls.len(), 2);
    for call in &calls {
        assert_eq!(call.url, MONDAY_API);
        assert_eq!(call.method, Method::POST);
        assert_eq!(call.headers["api-version"], MONDAY_API_VERSION);
        assert!(!call.headers.contains_key(http::header::AUTHORIZATION));
    }
    assert_eq!(
        calls[0].body.as_ref().unwrap(),
        &json!({
            "query": MONDAY_FIRST, "variables": {"board":"123"}
        })
    );
    assert_eq!(
        calls[1].body.as_ref().unwrap(),
        &json!({
            "query": MONDAY_NEXT, "variables":{"cursor":cursor}
        })
    );
}

#[tokio::test]
async fn monday_no_api_no_identity_or_bad_input_fail_before_call() {
    let owner = support::user();
    let (fake, service) = support::connected(APP, vec![first("123", "11", None)]);
    let other = RoxUserIdStr::try_from_email("other@example.com").unwrap();
    assert_eq!(
        read_monday_board(service.as_ref(), &other, actor(), "123")
            .await
            .err(),
        Some(ReadError::ConnectionUnavailable),
    );
    assert_eq!(
        read_monday_board(service.as_ref(), &owner, actor(), "123/../456")
            .await
            .err(),
        Some(ReadError::InvalidInput),
    );
    assert!(fake.api_calls().is_empty());
    let fake = FakeConnectors::new()
        .with_catalog_app(APP)
        .with_connection(&owner, FakeConnection::app(APP).naming_no_account());
    assert_eq!(
        read_monday_board(&fake.build(), &owner, actor(), "123")
            .await
            .err(),
        Some(ReadError::ConnectionUnavailable),
    );
    assert!(fake.api_calls().is_empty());
}

#[tokio::test]
async fn monday_mcp_only_grant_is_not_an_api_grant() {
    let owner = support::user();
    let fake = FakeConnectors::new()
        .with_overlay(APP, "https://mcp.monday.com/mcp")
        .with_connection(&owner, FakeConnection::app(APP));
    assert_eq!(
        read_monday_board(&fake.build(), &owner, actor(), "123")
            .await
            .err(),
        Some(ReadError::ConnectionUnavailable),
    );
    assert!(fake.api_calls().is_empty());
}

#[tokio::test]
async fn monday_revoked_after_answer_discards_all_data() {
    let owner = support::user();
    let fake = FakeConnectors::new().with_catalog_app(APP);
    let accounts = fake.accounts();
    let owner_for_response = owner.clone();
    let fake = fake.with_connection(
        &owner,
        FakeConnection::app(APP).answering_with(move |_| {
            accounts.disable(&owner_for_response, APP);
            first("123", "11", None)
        }),
    );
    assert_eq!(
        read_monday_board(&fake.build(), &owner, actor(), "123")
            .await
            .err(),
        Some(ReadError::ConnectionUnavailable),
    );
    assert_eq!(fake.api_calls().len(), 1);
}

#[tokio::test]
async fn monday_changed_credential_between_pages_does_not_read_next() {
    let owner = support::user();
    let fake = FakeConnectors::new().with_catalog_app(APP);
    let accounts = fake.accounts();
    let owner_for_response = owner.clone();
    let fake = fake.with_connection(
        &owner,
        FakeConnection::app(APP).answering_with(move |_| {
            accounts.switch(&owner_for_response, APP, "different");
            first("123", "11", Some("next"))
        }),
    );
    assert_eq!(
        read_monday_board(&fake.build(), &owner, actor(), "123")
            .await
            .err(),
        Some(ReadError::ConnectionUnavailable),
    );
    assert_eq!(fake.api_calls().len(), 1);
}

#[tokio::test]
async fn monday_rejects_repeated_cursor_duplicate_id_and_budget_without_partial_output() {
    for replies in [
        vec![first("123", "11", Some("next")), next("12", Some("next"))],
        vec![first("123", "11", Some("next")), next("11", None)],
        vec![
            first("123", "11", Some("next")),
            monday_answer(json!({
                "data":{"next_items_page":{"cursor":null,"items":[{"id":"12","name":"Synthetic","board":{"id":"456"}}]}}
            })),
        ],
    ] {
        let (fake, service) = support::connected(APP, replies);
        assert_eq!(
            read_monday_board(service.as_ref(), &support::user(), actor(), "123")
                .await
                .err(),
            Some(ReadError::InvalidResponse),
        );
        assert_eq!(fake.api_calls().len(), 2);
    }
    let mut replies = vec![first("123", "1", Some("1"))];
    for n in 2..=MAX_PAGES {
        replies.push(next(&n.to_string(), Some(&n.to_string())));
    }
    let (fake, service) = support::connected(APP, replies);
    assert_eq!(
        read_monday_board(service.as_ref(), &support::user(), actor(), "123")
            .await
            .err(),
        Some(ReadError::LimitReached),
    );
    assert_eq!(fake.api_calls().len(), MAX_PAGES);
}

#[tokio::test]
async fn monday_refuses_graphql_partial_errors_wrong_board_and_unpinned_response() {
    let responses = [
        monday_answer(json!({
            "data":{"boards":[{"id":"123","items_page":{"items":[],"cursor":null}}]},
            "errors":[{"message":"secret"}]
        })),
        first("456", "11", None),
        support::ok(json!({
            "data":{"boards":[{"id":"123","items_page":{"items":[],"cursor":null}}]}
        })),
        support::answer(StatusCode::TOO_MANY_REQUESTS, json!({"secret":"value"})),
    ];
    let expected = [
        ReadError::Provider,
        ReadError::InvalidResponse,
        ReadError::InvalidResponse,
        ReadError::Http(429),
    ];
    for (response, expected) in responses.into_iter().zip(expected) {
        let (fake, service) = support::connected(APP, vec![response]);
        let error = read_monday_board(service.as_ref(), &support::user(), actor(), "123")
            .await
            .err()
            .unwrap();
        assert_eq!(error, expected);
        assert!(!format!("{error:?}").contains("secret"));
        assert_eq!(fake.api_calls().len(), 1);
    }
}

fn bitrix_rows(start: u64, count: u64) -> Vec<Value> {
    (start + 1..=start + count)
        .map(|id| {
            json!({
                "id": id.to_string(), "title": "Synthetic", "groupId":"42"
            })
        })
        .collect()
}

#[test]
fn bitrix_fixed_read_and_two_pages() {
    assert_eq!(BITRIX_TASK_LIST_PATH, "/rest/tasks.task.list");
    assert_eq!(
        bitrix_task_page_body(42, 0).unwrap(),
        json!({
            "order":{"ID":"asc"}, "filter":{"GROUP_ID":42},
            "select":["ID","TITLE","GROUP_ID"], "start":0
        })
    );
    assert!(
        !bitrix_task_page_body(42, 50)
            .unwrap()
            .as_object()
            .unwrap()
            .contains_key("auth")
    );
    let first = support::ok(json!({"result":{"tasks":bitrix_rows(0, 50)},"total":51,"next":50}));
    let second = support::ok(json!({"result":{"tasks":bitrix_rows(50, 1)},"total":51}));
    let page = parse_bitrix_task_page(&first, 42, 0).unwrap();
    assert_eq!(page.items.len(), 50);
    assert_eq!(page.next_start, Some(50));
    let page = parse_bitrix_task_page(&second, 42, 50).unwrap();
    assert_eq!(page.items[0].id, "51");
    assert_eq!(page.next_start, None);
}

#[test]
fn bitrix_refuses_scope_mismatch_error_v3_and_inconsistent_pagination() {
    let cases = [
        json!({"result":{"tasks":[{"id":"1","title":"Synthetic","groupId":"99"}]},"total":1}),
        json!({"result":{"items":[]},"total":0}),
        json!({"result":{"tasks":[{"id":"1","title":"Synthetic","groupId":"42"}]},"total":100}),
        json!({"result":{"tasks":bitrix_rows(0, 50)},"total":100,"next":100}),
        json!({"result":{"tasks":[{"id":"1","title":"Synthetic","groupId":"42"},{"id":"1","title":"Synthetic","groupId":"42"}]},"total":2}),
    ];
    for body in cases {
        assert_eq!(
            parse_bitrix_task_page(&support::ok(body), 42, 0).err(),
            Some(ReadError::InvalidResponse)
        );
    }
    let error = support::ok(json!({"error":"expired_token","error_description":"secret"}));
    assert_eq!(
        parse_bitrix_task_page(&error, 42, 0).err(),
        Some(ReadError::Provider)
    );
    assert_eq!(
        bitrix_task_page_body(0, 0).err(),
        Some(ReadError::InvalidInput)
    );
    assert_eq!(
        bitrix_task_page_body(42, 1).err(),
        Some(ReadError::InvalidInput)
    );
    assert_eq!(
        bitrix_task_page_body(42, 500).err(),
        Some(ReadError::InvalidInput)
    );
    let last = support::ok(json!({"result":{"tasks":bitrix_rows(450, 50)},"total":501}));
    assert_eq!(
        parse_bitrix_task_page(&last, 42, 450).err(),
        Some(ReadError::LimitReached)
    );
}
