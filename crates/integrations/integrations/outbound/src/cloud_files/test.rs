use super::*;

#[test]
fn paths_cannot_select_an_origin_or_escape_the_disk() {
    for path in [
        "https://example.org",
        "//example.org/x",
        "/../file",
        "/a/./b",
        "/a\\b",
        "/a//b",
    ] {
        assert!(matches!(mail_url(path), Err(CloudFileError::InvalidPath)));
        assert!(matches!(
            yandex_url(path, false),
            Err(CloudFileError::InvalidPath)
        ));
    }
    let url = mail_url("/report #1?%2F.pdf").unwrap();
    assert_eq!(url.host_str(), Some("webdav.cloud.mail.ru"));
    assert_eq!(url.path(), "/report%20%231%3F%252F.pdf");
    assert_eq!(url.query(), None);
    assert_eq!(mail_url("/").unwrap().path(), "/");
    let url = yandex_url("/report #1?%2F.pdf", false).unwrap();
    assert_eq!(url.host_str(), Some("cloud-api.yandex.net"));
    assert_eq!(
        url.query_pairs().next().unwrap().1,
        "disk:/report #1?%2F.pdf"
    );
}

#[test]
fn listing_uses_only_read_operations_and_bounded_depth() {
    let client = CloudFiles::new().unwrap();
    let mail = client
        .mail_list_request("user@example.com", "placeholder", "/")
        .unwrap()
        .build()
        .unwrap();
    assert_eq!(mail.method().as_str(), "PROPFIND");
    assert_eq!(mail.headers()["depth"], "1");
    assert!(mail.headers()[reqwest::header::AUTHORIZATION].is_sensitive());
    let disk = client
        .yandex_request(yandex_url("/", false).unwrap(), "placeholder")
        .unwrap()
        .build()
        .unwrap();
    assert_eq!(disk.method(), Method::GET);
    assert!(
        client
            .yandex_request(Url::parse("https://example.org").unwrap(), "placeholder")
            .is_err()
    );
    assert_eq!(
        disk.headers()[reqwest::header::AUTHORIZATION],
        "OAuth placeholder"
    );
    assert!(disk.headers()[reqwest::header::AUTHORIZATION].is_sensitive());
}

#[test]
fn signed_download_links_are_restricted() {
    fn link(href: &str, method: &str, templated: bool) -> DownloadLink {
        DownloadLink {
            href: href.to_owned(),
            method: method.into(),
            templated,
        }
    }
    assert!(
        link(
            "https://downloader.disk.yandex.ru/file?signature=placeholder",
            "GET",
            false
        )
        .url()
        .is_ok()
    );
    for href in [
        "http://downloader.disk.yandex.ru/file",
        "https://downloader.disk.yandex.ru.example.org/file",
        "https://127.0.0.1/file",
        "https://user@downloader.disk.yandex.ru/file",
        "https://downloader.disk.yandex.ru:444/file",
        "https://downloader.disk.yandex.ru/file#fragment",
    ] {
        assert!(matches!(
            link(href, "GET", false).url(),
            Err(CloudFileError::InvalidDownloadLink)
        ));
    }
    assert!(
        link("https://downloader.disk.yandex.ru/file", "PUT", false)
            .url()
            .is_err()
    );
    assert!(
        link("https://downloader.disk.yandex.ru/file", "GET", true)
            .url()
            .is_err()
    );
}

#[tokio::test]
async fn read_rejects_redirects_errors_and_oversized_bodies() {
    use axum::{Router, body::Body, routing::get};
    use bytes::Bytes;
    use std::convert::Infallible;
    let router = Router::new()
        .route("/ok", get(|| async { "four" }))
        .route(
            "/redirect",
            get(|| async { (StatusCode::FOUND, [(reqwest::header::LOCATION, "/ok")]) }),
        )
        .route("/forbidden", get(|| async { StatusCode::FORBIDDEN }))
        .route(
            "/stream",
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
    assert_eq!(
        read(client.get(format!("{origin}/ok")), 4).await.unwrap(),
        b"four"
    );
    for path in ["ok", "stream"] {
        assert!(matches!(
            read(client.get(format!("{origin}/{path}")), 3).await,
            Err(CloudFileError::TooLarge)
        ));
    }
    assert!(matches!(
        read(client.get(format!("{origin}/stream")), 5).await,
        Err(CloudFileError::TooLarge)
    ));
    for (path, status) in [
        ("redirect", StatusCode::FOUND),
        ("forbidden", StatusCode::FORBIDDEN),
    ] {
        assert!(
            matches!(read(client.get(format!("{origin}/{path}")), 100).await, Err(CloudFileError::Status(actual)) if actual == status)
        );
    }
    server.abort();
}
