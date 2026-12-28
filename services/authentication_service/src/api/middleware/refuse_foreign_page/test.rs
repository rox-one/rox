use super::*;
use axum::{Router, body::Body, routing::get};
use tower::ServiceExt;

const HOST: &str = "app.rox.one";

/// The answer to a request with these headers, on a route that signs in.
async fn answer(headers: &[(&str, &str)]) -> (StatusCode, bool) {
    let mut request = Request::builder().uri("/code").header(header::HOST, HOST);
    for (name, value) in headers {
        request = request.header(*name, *value);
    }
    let response = Router::new()
        .route(
            "/code",
            get(|| async { ([(header::SET_COOKIE, "session=fake")], "signed in") }),
        )
        .layer(axum::middleware::from_fn(handler))
        .oneshot(request.body(Body::empty()).unwrap())
        .await
        .unwrap();
    (
        response.status(),
        response.headers().contains_key(header::SET_COOKIE),
    )
}

#[tokio::test]
async fn our_pages_apps_and_programs_redeem_a_code() {
    let allowed: [&[(&str, &str)]; 8] = [
        // The website on its own host: a same-origin GET names no origin.
        &[
            ("sec-fetch-site", "same-origin"),
            ("sec-fetch-mode", "cors"),
            ("accept", "*/*"),
        ],
        // The website calling another host of ours.
        &[
            ("origin", "https://app.rox.one"),
            ("sec-fetch-site", "same-site"),
            ("sec-fetch-mode", "cors"),
        ],
        // The apps' HTTP client names the webview's origin.
        &[("origin", "tauri://localhost")],
        &[("origin", "http://tauri.localhost")],
        &[("origin", "https://tauri.localhost")],
        // A proxy that serves the page and the API from one host.
        &[("origin", "https://app.rox.one"), ("accept", "*/*")],
        // Programs, Node's fetch among them.
        &[],
        &[("sec-fetch-mode", "cors"), ("accept", "*/*")],
    ];
    for headers in allowed {
        assert_eq!(answer(headers).await, (StatusCode::OK, true), "{headers:?}");
    }
}

#[tokio::test]
async fn any_other_browser_request_gets_no_session() {
    let refused: [&[(&str, &str)]; 9] = [
        // Opened as a page: from elsewhere, from our page, and by hand.
        &[
            ("sec-fetch-site", "cross-site"),
            ("sec-fetch-mode", "navigate"),
        ],
        &[
            ("sec-fetch-site", "same-origin"),
            ("sec-fetch-mode", "navigate"),
        ],
        &[("sec-fetch-site", "none"), ("sec-fetch-mode", "navigate")],
        // A browser without `Sec-Fetch-*`.
        &[("accept", "text/html,application/xhtml+xml,*/*;q=0.8")],
        // Loaded as an image, even by our page.
        &[
            ("sec-fetch-site", "same-origin"),
            ("sec-fetch-mode", "no-cors"),
        ],
        // Another host of the same site, without an origin.
        &[("sec-fetch-site", "same-site"), ("sec-fetch-mode", "cors")],
        // Scripts of foreign and of nameless pages.
        &[
            ("origin", "https://elsewhere.example"),
            ("sec-fetch-mode", "cors"),
        ],
        &[("origin", "https://app.rox.one.elsewhere.example")],
        &[("origin", "null")],
    ];
    for headers in refused {
        assert_eq!(
            answer(headers).await,
            (StatusCode::FORBIDDEN, false),
            "{headers:?}"
        );
    }
}
