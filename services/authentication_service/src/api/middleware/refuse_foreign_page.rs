//! Lets only Rox's own pages, its apps and programs trade a sign-in code for a
//! session.

use axum::{
    extract::Request,
    http::{HeaderMap, StatusCode, Uri, header},
    middleware::Next,
    response::{IntoResponse, Response},
};

#[cfg(test)]
mod test;

const REFUSAL: &str = "enter the code in Rox";

/// Refuses a browser request that Rox's own page did not send by script.
///
/// The routes behind this answer with session cookies to a plain `GET`, so the
/// page that asked must be the one that gets them. Rox's website calls them
/// with `fetch`, and so do its apps, whose HTTP client names the app's origin.
/// Nothing opens them as a page.
pub(in crate::api) async fn handler(request: Request, next: Next) -> Response {
    if let Err(reason) = sent_by_our_page(request.headers(), request.uri()) {
        tracing::warn!(reason, "refused to redeem a sign-in code");
        return (StatusCode::FORBIDDEN, REFUSAL).into_response();
    }
    next.run(request).await
}

/// Browsers describe each request in `Sec-Fetch-*` headers, which no page can
/// set, and name the page in `Origin` unless it calls its own host. Programs
/// send neither, or only a mode, as Node does.
fn sent_by_our_page(headers: &HeaderMap, uri: &Uri) -> Result<(), &'static str> {
    let is_one_of = |name: &str, accepted: &[&str]| {
        headers.get(name).is_none_or(|value| {
            accepted
                .iter()
                .any(|accepted| value.as_bytes().eq_ignore_ascii_case(accepted.as_bytes()))
        })
    };
    if !is_one_of("sec-fetch-mode", &["cors", "same-origin"]) || opens_a_page(headers) {
        return Err("not_a_script_request");
    }
    let Some(origin) = headers.get(header::ORIGIN) else {
        return is_one_of("sec-fetch-site", &["same-origin"])
            .then_some(())
            .ok_or("foreign_site");
    };
    origin
        .to_str()
        .is_ok_and(|origin| {
            rox_cors::is_app_origin(origin) || rox_cors::is_same_host_origin(origin, headers, uri)
        })
        .then_some(())
        .ok_or("foreign_origin")
}

/// Browsers too old for `Sec-Fetch-*` still ask for HTML when they open a
/// page, and `fetch` does not.
fn opens_a_page(headers: &HeaderMap) -> bool {
    headers
        .get(header::ACCEPT)
        .and_then(|accept| accept.to_str().ok())
        .is_some_and(|accept| accept.to_ascii_lowercase().contains("text/html"))
}
