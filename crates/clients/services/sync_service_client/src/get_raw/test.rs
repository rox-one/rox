use std::io::{Read as _, Write as _};

use super::*;

/// A client whose one request is answered with `response`.
fn answered_with(response: &'static str) -> SyncServiceClient {
    let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
    let address = listener.local_addr().unwrap();
    std::thread::spawn(move || {
        let (mut socket, _) = listener.accept().unwrap();
        let mut request = [0; 4096];
        let read = socket.read(&mut request).unwrap();
        assert!(request[..read].starts_with(b"GET /document/doc/raw "));
        socket.write_all(response.as_bytes()).unwrap();
    });
    SyncServiceClient::new_without_redirects("key".into(), format!("http://{address}"))
}

#[tokio::test]
async fn a_missing_room_is_not_an_error_and_a_failure_is() {
    let found = answered_with("HTTP/1.1 200 OK\r\ncontent-length: 2\r\n\r\n{}");
    assert_eq!(found.find_raw("doc").await.unwrap().as_deref(), Some("{}"));

    let missing = answered_with("HTTP/1.1 404 Not Found\r\ncontent-length: 0\r\n\r\n");
    assert_eq!(missing.find_raw("doc").await.unwrap(), None);

    for response in [
        "HTTP/1.1 401 Unauthorized\r\ncontent-length: 0\r\n\r\n",
        "HTTP/1.1 302 Found\r\nlocation: /elsewhere\r\ncontent-length: 0\r\n\r\n",
        "HTTP/1.1 503 Service Unavailable\r\ncontent-length: 0\r\n\r\n",
    ] {
        assert!(answered_with(response).find_raw("doc").await.is_err());
    }
}
