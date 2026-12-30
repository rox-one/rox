use super::*;

#[test]
fn figma_metadata_is_a_read_only_fixed_origin_oauth_request() {
    let request = FigmaFiles::new()
        .unwrap()
        .metadata_request("synthetic-oauth", "Ab123")
        .unwrap()
        .build()
        .unwrap();
    assert_eq!(request.method(), reqwest::Method::GET);
    assert_eq!(
        request.url().as_str(),
        "https://api.figma.com/v1/files/Ab123/meta"
    );
    let authorization = &request.headers()[reqwest::header::AUTHORIZATION];
    assert_eq!(authorization, "Bearer synthetic-oauth");
    assert!(authorization.is_sensitive());
    assert_eq!(
        request.headers()[reqwest::header::ACCEPT],
        "application/json"
    );
    assert!(request.body().is_none());
}

#[test]
fn keys_and_credentials_do_not_accept_paths_or_header_injection() {
    let client = FigmaFiles::new().unwrap();
    for key in [
        "",
        "..",
        "a/b",
        "a%2fb",
        "a?scope=write",
        "https://example.com",
        "a#frag",
    ] {
        assert!(matches!(metadata_url(key), Err(FigmaError::InvalidFileKey)));
    }
    assert!(matches!(
        metadata_url(&"a".repeat(129)),
        Err(FigmaError::InvalidFileKey)
    ));
    for token in ["", " ", "two words", "a\r\nX-Header: b"] {
        assert!(matches!(
            client.metadata_request(token, "Ab123"),
            Err(FigmaError::InvalidCredential)
        ));
    }
}

#[tokio::test]
async fn metadata_response_is_bounded_and_projects_only_needed_fields() {
    use axum::{Router, body::Body, routing::get};
    use bytes::Bytes;
    use std::convert::Infallible;
    let metadata = r#"{"file":{"name":"Synthetic","version":"42","editorType":"figma","creator":{"email":"not-returned"},"thumbnail_url":"https://example.invalid/private"}}"#;
    let router = Router::new()
        .route("/ok", get(move || async move { metadata }))
        .route("/invalid", get(|| async { "not-json" }))
        .route("/forbidden", get(|| async { StatusCode::FORBIDDEN }))
        .route("/missing", get(|| async { StatusCode::NOT_FOUND }))
        .route(
            "/redirect",
            get(|| async { (StatusCode::FOUND, [(reqwest::header::LOCATION, "/ok")]) }),
        )
        .route(
            "/limited",
            get(|| async {
                (
                    StatusCode::TOO_MANY_REQUESTS,
                    [(reqwest::header::RETRY_AFTER, "120")],
                )
            }),
        )
        .route(
            "/chunks",
            get(|| async {
                Body::from_stream(futures::stream::iter([
                    Ok::<_, Infallible>(Bytes::from_static(b"four")),
                    Ok::<_, Infallible>(Bytes::from_static(b"more")),
                ]))
            }),
        );
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let origin = format!("http://{}", listener.local_addr().unwrap());
    let server = tokio::spawn(async move { axum::serve(listener, router).await.unwrap() });
    let client = client_builder(AddressPolicy::AnyAddress).build().unwrap();
    let response = client.get(format!("{origin}/ok")).send().await.unwrap();
    let result = metadata_response(response, MAX_METADATA).await.unwrap();
    assert_eq!(result.name, "Synthetic");
    assert_eq!(result.version, "42");
    assert_eq!(result.editor_type, "figma");
    for (path, status) in [
        ("redirect", StatusCode::FOUND),
        ("forbidden", StatusCode::FORBIDDEN),
        ("missing", StatusCode::NOT_FOUND),
    ] {
        let response = client.get(format!("{origin}/{path}")).send().await.unwrap();
        assert!(matches!(metadata_response(response, MAX_METADATA).await,
            Err(FigmaError::Status(actual)) if actual == status));
    }
    let response = client
        .get(format!("{origin}/limited"))
        .send()
        .await
        .unwrap();
    assert!(matches!(
        metadata_response(response, MAX_METADATA).await,
        Err(FigmaError::RateLimited {
            retry_after_secs: Some(120)
        })
    ));
    let response = client
        .get(format!("{origin}/invalid"))
        .send()
        .await
        .unwrap();
    assert!(matches!(
        metadata_response(response, MAX_METADATA).await,
        Err(FigmaError::InvalidResponse)
    ));
    for (path, limit) in [("ok", 4), ("chunks", 5)] {
        let response = client.get(format!("{origin}/{path}")).send().await.unwrap();
        assert!(matches!(
            metadata_response(response, limit).await,
            Err(FigmaError::TooLarge)
        ));
    }
    server.abort();
}
