use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use super::*;

fn config() -> EgressS3Config {
    EgressS3Config {
        bucket: "recordings".to_owned(),
        region: "us-east-1".to_owned(),
        access_key: "test-access-key".to_owned(),
        secret: "test-secret".to_owned(),
        endpoint: None,
    }
}

/// Storage that answers every request with `status`; returns its address.
async fn storage_answering(status: &'static str) -> String {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let address = listener.local_addr().unwrap();
    tokio::spawn(async move {
        while let Ok((mut stream, _)) = listener.accept().await {
            let mut request = [0_u8; 8192];
            let _ = stream.read(&mut request).await;
            let answer =
                format!("HTTP/1.1 {status}\r\ncontent-length: 0\r\nconnection: close\r\n\r\n");
            let _ = stream.write_all(answer.as_bytes()).await;
        }
    });
    format!("http://{address}")
}

#[tokio::test]
async fn storage_that_takes_files_lets_the_recording_start() {
    let endpoint = storage_answering("200 OK").await;

    assert!(check_recording_upload(&config(), &endpoint).await.is_ok());
}

#[tokio::test]
async fn storage_that_refuses_writes_stops_the_recording() {
    let endpoint = storage_answering("403 Forbidden").await;

    assert!(check_recording_upload(&config(), &endpoint).await.is_err());
}

#[tokio::test]
async fn an_address_only_the_recorder_can_open_does_not_stop_the_recording() {
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let endpoint = format!("http://{}", listener.local_addr().unwrap());
    drop(listener);

    assert!(check_recording_upload(&config(), &endpoint).await.is_ok());
}
