use super::*;

const STATE: &str = "state-of-this-launch";

fn page() -> Url {
    Url::parse("https://app.rox.one/app/desktop-sign-in?challenge=abc").unwrap()
}

/// Sends `request` to a listener waiting for `STATE` and returns the answer.
async fn send(port: u16, request: &str) -> String {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
    stream.write_all(request.as_bytes()).await.unwrap();
    let mut answer = String::new();
    stream.read_to_string(&mut answer).await.unwrap();
    answer
}

#[test]
fn the_page_gets_the_state_and_only_a_port() {
    assert_eq!(
        with_callback(&page(), "a b", 49152),
        "https://app.rox.one/app/desktop-sign-in?challenge=abc&state=a+b&port=49152"
    );
    assert_eq!(
        done_page(&page()).as_str(),
        "https://app.rox.one/app/desktop-sign-in?done=1"
    );
}

#[test]
fn only_the_callback_with_the_right_state_carries_a_code() {
    let code = |line: &str| callback_code(&format!("{line} HTTP/1.1\r\n\r\n"), STATE);
    assert_eq!(
        code("GET /callback?code=c%2B1&state=state-of-this-launch").as_deref(),
        Some("c+1")
    );
    for ignored in [
        "GET /callback?code=c1&state=other",
        "GET /callback?code=c1",
        "GET /callback?code=&state=state-of-this-launch",
        "GET /callback?state=state-of-this-launch",
        "GET /favicon.ico?code=c1&state=state-of-this-launch",
        "POST /callback?code=c1&state=state-of-this-launch",
        "",
    ] {
        assert_eq!(code(ignored), None, "{ignored}");
    }
}

#[tokio::test]
async fn the_code_arrives_past_silent_and_foreign_connections() {
    let listener = TcpListener::bind(("127.0.0.1", 0)).await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let done = done_page(&page());
    let waiting = tokio::spawn(async move { receive_code(&listener, STATE, &done).await });

    // A browser's spare connection, which sends nothing.
    let _silent = TcpStream::connect(("127.0.0.1", port)).await.unwrap();
    let foreign = send(port, "GET /callback?code=evil&state=guess HTTP/1.1\r\n\r\n").await;
    assert!(foreign.starts_with("HTTP/1.1 404"), "{foreign}");

    let answer = send(
        port,
        "GET /callback?code=c1&state=state-of-this-launch HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n",
    )
    .await;
    assert!(answer.starts_with("HTTP/1.1 303"), "{answer}");
    assert!(
        answer.contains("Location: https://app.rox.one/app/desktop-sign-in?done=1\r\n"),
        "{answer}"
    );
    assert_eq!(waiting.await.unwrap().unwrap(), "c1");
}

#[test]
fn a_new_sign_in_cancels_the_one_before() {
    let sign_in = BrowserSignIn::default();
    let first = sign_in.replace();
    let second = sign_in.replace();
    assert!(first.is_cancelled());
    assert!(!second.is_cancelled());
}
