//! E2B as its API and `envd` answer, and a desktop that notes what it runs.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use axum::{
    Json, Router,
    body::{Body, Bytes},
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use serde_json::{Value, json};
use uuid::Uuid;

use super::port::{ComputerError, ComputerHost, Ran, ScreenUse};
use super::tools::{Act, Step, take, tools};
use super::{E2bComputers, E2bConfig};

const KEY: &str = "e2b_test";
const WAIT: Duration = Duration::from_secs(5);

/// What the fake answers a program with: what it prints, and how it ends.
#[derive(Clone)]
enum Program {
    Ends(&'static str, i32),
    /// Prints and goes on.
    Runs(&'static str),
    /// `envd` refuses to start it, in a stream that says 200.
    Refused,
}

#[derive(Clone)]
struct Fake(Arc<Mutex<State_>>);

struct State_ {
    token: Option<&'static str>,
    create: StatusCode,
    on: bool,
    program: Program,
    created: Vec<(Value, Option<String>)>,
    ran: Vec<Value>,
    looked_up: usize,
}

fn frame(flag: u8, body: &Value) -> Vec<u8> {
    let body = body.to_string().into_bytes();
    let mut frame = vec![flag];
    frame.extend(u32::try_from(body.len()).unwrap().to_be_bytes());
    frame.extend(body);
    frame
}

fn sandbox(token: Option<&str>) -> Response {
    Json(json!({ "sandboxID": "sbx1", "envdAccessToken": token, "domain": null })).into_response()
}

async fn create(State(fake): State<Fake>, headers: HeaderMap, Json(body): Json<Value>) -> Response {
    let mut fake = fake.0.lock().unwrap();
    assert_eq!(headers["x-api-key"], KEY);
    let key = headers
        .get("idempotency-key")
        .map(|key| key.to_str().unwrap().to_owned());
    fake.created.push((body, key));
    if fake.create != StatusCode::CREATED {
        return fake.create.into_response();
    }
    fake.on = true;
    sandbox(fake.token)
}

async fn look_up(State(fake): State<Fake>, Path(id): Path<String>) -> Response {
    let mut fake = fake.0.lock().unwrap();
    fake.looked_up += 1;
    if fake.on && id == "sbx1" {
        sandbox(fake.token)
    } else {
        StatusCode::NOT_FOUND.into_response()
    }
}

async fn kill(State(fake): State<Fake>, Path(_): Path<String>) -> StatusCode {
    let mut fake = fake.0.lock().unwrap();
    if std::mem::take(&mut fake.on) {
        StatusCode::NO_CONTENT
    } else {
        StatusCode::NOT_FOUND
    }
}

async fn start(State(fake): State<Fake>, headers: HeaderMap, body: Bytes) -> Response {
    let mut fake = fake.0.lock().unwrap();
    if !fake.on {
        return StatusCode::BAD_GATEWAY.into_response();
    }
    assert_eq!(headers["e2b-sandbox-id"], "sbx1");
    assert_eq!(headers["e2b-sandbox-port"], "49983");
    assert_eq!(headers["x-access-token"], "envd-token");
    assert_eq!(headers["content-type"], "application/connect+json");
    assert!(headers.get("x-api-key").is_none());
    assert_eq!(body[0], 0);
    assert_eq!(
        body[1..5],
        u32::try_from(body.len() - 5).unwrap().to_be_bytes()
    );
    let request: Value = serde_json::from_slice(&body[5..]).unwrap();
    fake.ran.push(request["process"].clone());

    let printed = |text: &str| {
        [
            frame(0, &json!({ "event": { "start": { "pid": 7 } } })),
            frame(
                0,
                &json!({ "event": { "data": { "stdout": BASE64.encode(text) } } }),
            ),
        ]
        .concat()
    };
    match fake.program.clone() {
        Program::Ends(text, code) => {
            let end = if code == 0 {
                json!({ "event": { "end": { "exited": true, "status": "exit status 0" } } })
            } else {
                json!({ "event": { "end": { "exitCode": code, "exited": true } } })
            };
            let all = [printed(text), frame(0, &end), frame(2, &json!({}))].concat();
            // In pieces that end in the middle of frames.
            let pieces: Vec<_> = all.chunks(7).map(<[u8]>::to_vec).collect();
            let pieces = pieces.into_iter().map(Ok::<_, std::io::Error>);
            Body::from_stream(futures::stream::iter(pieces)).into_response()
        }
        Program::Runs(text) => {
            use futures::StreamExt as _;
            let first = futures::stream::once({
                let printed = printed(text);
                async move { Ok::<_, std::io::Error>(printed) }
            });
            Body::from_stream(first.chain(futures::stream::pending())).into_response()
        }
        Program::Refused => {
            let error = json!({ "error": { "code": "invalid_argument", "message": "no" } });
            frame(2, &error).into_response()
        }
    }
}

async fn e2b() -> (Fake, E2bComputers) {
    let fake = Fake(Arc::new(Mutex::new(State_ {
        token: Some("envd-token"),
        create: StatusCode::CREATED,
        on: true,
        program: Program::Ends("", 0),
        created: Vec::new(),
        ran: Vec::new(),
        looked_up: 0,
    })));
    let app = Router::new()
        .route("/v2/sandboxes", post(create))
        .route("/sandboxes/{id}", get(look_up).delete(kill))
        .route("/process.Process/Start", post(start))
        .with_state(fake.clone());
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let url = format!("http://{}", listener.local_addr().unwrap());
    tokio::spawn(async move { axum::serve(listener, app).await.unwrap() });
    let computers = E2bComputers::at(E2bConfig::new(KEY).unwrap(), &url, &url).unwrap();
    (fake, computers)
}

impl Fake {
    fn runs(&self, program: Program) {
        self.0.lock().unwrap().program = program;
    }
}

#[tokio::test]
async fn a_computer_is_turned_on_without_network_and_for_its_time_only() {
    let (fake, computers) = e2b().await;
    let request = Uuid::from_u128(5);
    let opened = computers.open(request, Duration::from_secs(3_480)).await;
    assert_eq!(opened.as_deref(), Ok("sbx1"));
    let fake = fake.0.lock().unwrap();
    assert_eq!(
        fake.created,
        [(
            json!({
                "templateID": "desktop", "timeout": 3480, "cpuCount": 2, "memoryMB": 2048,
                "allow_internet_access": false,
            }),
            Some(request.to_string()),
        )]
    );
    // The desktop, then its screen with two passwords of its own.
    let args = |index: usize| fake.ran[index]["args"].as_array().unwrap().clone();
    assert_eq!(args(0)[3..], [json!("1024"), json!("768")]);
    let passwords = args(1)[4..].to_vec();
    assert_eq!(passwords.len(), 2);
    assert_ne!(passwords[0], passwords[1]);
    assert!(passwords.iter().all(|one| one.as_str().unwrap().len() == 8));
}

/// Without a token `envd` would run anybody's commands.
#[tokio::test]
async fn a_computer_without_a_token_or_a_desktop_is_turned_off_again() {
    let (fake, computers) = e2b().await;
    fake.0.lock().unwrap().token = None;
    let opened = computers.open(Uuid::nil(), WAIT).await;
    assert_eq!(opened, Err(ComputerError::Unavailable));
    assert!(!fake.0.lock().unwrap().on);
    assert_eq!(fake.0.lock().unwrap().ran.len(), 0);

    let (fake, computers) = e2b().await;
    fake.runs(Program::Ends("", 1));
    let opened = computers.open(Uuid::nil(), WAIT).await;
    assert!(matches!(opened, Err(ComputerError::Failed(_))));
    assert!(!fake.0.lock().unwrap().on);
}

#[tokio::test]
async fn a_full_or_refusing_host_is_told_apart() {
    for (status, expected) in [
        (StatusCode::TOO_MANY_REQUESTS, ComputerError::Busy),
        (StatusCode::UNAUTHORIZED, ComputerError::Unavailable),
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            ComputerError::Unavailable,
        ),
    ] {
        let (fake, computers) = e2b().await;
        fake.0.lock().unwrap().create = status;
        assert_eq!(computers.open(Uuid::nil(), WAIT).await, Err(expected));
    }
}

/// Another instance, which never saw the computer's token, asks for it once.
#[tokio::test]
async fn a_program_runs_and_its_output_is_cut() {
    let (fake, computers) = e2b().await;
    fake.runs(Program::Ends("hello world", 3));
    for most in [5, 100] {
        let ran = computers.run("sbx1", "echo", &["a b"], WAIT, most).await;
        let whole = b"hello world".to_vec();
        let expected = Ran {
            stdout: whole[..most.min(whole.len())].to_vec(),
            stderr: Vec::new(),
            cut: most == 5,
            exit_code: Some(3),
        };
        assert_eq!(ran, Ok(expected));
    }
    let fake = fake.0.lock().unwrap();
    assert_eq!(fake.looked_up, 1);
    assert_eq!(
        fake.ran[0],
        json!({ "cmd": "echo", "args": ["a b"], "envs": { "DISPLAY": ":0" } })
    );
}

#[tokio::test]
async fn a_program_that_goes_on_is_left_and_one_that_never_started_fails() {
    let (fake, computers) = e2b().await;
    fake.runs(Program::Runs("so far"));
    let wait = Duration::from_millis(300);
    let ran = computers
        .run("sbx1", "sleep", &[], wait, 100)
        .await
        .unwrap();
    assert_eq!((ran.stdout, ran.exit_code), (b"so far".to_vec(), None));

    fake.runs(Program::Refused);
    let ran = computers.run("sbx1", "nothing", &[], WAIT, 100).await;
    assert!(matches!(ran, Err(ComputerError::Failed(_))));
}

#[tokio::test]
async fn a_computer_that_turned_itself_off_is_gone_and_closing_it_again_is_fine() {
    let (fake, computers) = e2b().await;
    computers.run("sbx1", "true", &[], WAIT, 10).await.unwrap();
    assert_eq!(computers.check("sbx1").await, Ok(()));
    assert_eq!(computers.close("sbx1").await, Ok(()));
    assert_eq!(computers.check("sbx1").await, Err(ComputerError::Gone));
    assert_eq!(computers.close("sbx1").await, Ok(()));
    let ran = computers.run("sbx1", "true", &[], WAIT, 10).await;
    assert_eq!(ran, Err(ComputerError::Gone));
    // An id from elsewhere never reaches an address.
    let ran = computers.run("../v2/keys", "true", &[], WAIT, 10).await;
    assert_eq!(ran, Err(ComputerError::Gone));
    assert!(!fake.0.lock().unwrap().on);
}

/// The password is in the fragment, which is sent to no server, and the one to
/// look doesn't control.
#[tokio::test]
async fn a_link_lets_its_holder_do_what_it_is_for() {
    let (fake, computers) = e2b().await;
    fake.runs(Program::Ends("controls\n__BEGIN_VIEWONLY__\nonlylook\n", 0));
    for (for_use, password) in [
        (ScreenUse::View, "onlylook"),
        (ScreenUse::Control, "controls"),
    ] {
        let link = computers.screen("sbx1", for_use).await.unwrap();
        let (address, secret) = link.split_once('#').unwrap();
        assert_eq!(address, "wss://6080-sbx1.e2b.app/websockify");
        assert_eq!(secret, format!("password={password}"));
    }
    fake.runs(Program::Ends("", 1));
    assert!(computers.screen("sbx1", ScreenUse::View).await.is_err());
}

#[test]
fn neither_the_key_nor_a_token_is_shown() {
    let config = E2bConfig::new(KEY).unwrap();
    assert!(!format!("{config:?}").contains(KEY));
    assert!(E2bConfig::new(" ").is_none());
    assert!(E2bConfig::new("two words").is_none());
}

/// Runs what a step asks for and answers with what it is given.
struct Desktop {
    ran: Mutex<Vec<Vec<String>>>,
    answers: Ran,
}

fn desktop(stdout: &[u8], exit_code: Option<i32>) -> Desktop {
    Desktop {
        ran: Mutex::default(),
        answers: Ran {
            stdout: stdout.to_vec(),
            exit_code,
            ..Ran::default()
        },
    }
}

impl ComputerHost for Desktop {
    async fn open(&self, _: Uuid, _: Duration) -> Result<String, ComputerError> {
        unreachable!()
    }

    async fn run(
        &self,
        _: &str,
        program: &str,
        arguments: &[&str],
        _: Duration,
        _: usize,
    ) -> Result<Ran, ComputerError> {
        let all = std::iter::once(&program).chain(arguments);
        let all = all.map(|&word| word.to_owned()).collect();
        self.ran.lock().unwrap().push(all);
        Ok(self.answers.clone())
    }

    async fn check(&self, _: &str) -> Result<(), ComputerError> {
        unreachable!("no tool asks for it")
    }

    async fn screen(&self, _: &str, _: ScreenUse) -> Result<String, ComputerError> {
        unreachable!()
    }

    async fn end_screens(&self, _: &str) -> Result<(), ComputerError> {
        unreachable!()
    }

    async fn close(&self, _: &str) -> Result<(), ComputerError> {
        unreachable!()
    }
}

#[tokio::test(start_paused = true)]
async fn the_mouse_and_the_keyboard_do_as_told_and_the_screen_is_shown() {
    for (input, expected) in [
        (
            json!({ "action": "click", "x": 10, "y": 20 }),
            "mousemove 10 20 click 1",
        ),
        (
            json!({ "action": "double_click", "x": 5000, "y": 5000 }),
            "mousemove 1023 767 click --repeat 2 --delay 120 1",
        ),
        (
            json!({ "action": "right_click", "x": 1, "y": 2 }),
            "mousemove 1 2 click 3",
        ),
        (json!({ "action": "move", "x": 1, "y": 2 }), "mousemove 1 2"),
        (
            json!({ "action": "drag", "x": 1, "y": 2, "toX": 3, "toY": 4 }),
            "mousemove 1 2 mousedown 1 sleep 0.1 mousemove 3 4 sleep 0.1 mouseup 1",
        ),
        (
            json!({ "action": "scroll", "x": 1, "y": 2, "direction": "down" }),
            "mousemove 1 2 click --repeat 3 5",
        ),
        (
            json!({ "action": "type", "text": "--window $(id)" }),
            "type --clearmodifiers --delay 8 -- --window $(id)",
        ),
        (
            json!({ "action": "key", "keys": "ctrl+s" }),
            "key --clearmodifiers -- ctrl+s",
        ),
    ] {
        let desktop = desktop(BASE64.encode("a png").as_bytes(), Some(0));
        let step = Step::of("computer-act", &input).unwrap();
        let answer = take(&desktop, "sbx1", &step).await.unwrap();
        assert_eq!(answer.screen.as_deref(), Some(b"a png".as_slice()));
        let ran = desktop.ran.lock().unwrap();
        assert_eq!(ran[0].join(" "), format!("xdotool {expected}"));
        assert!(ran[1][2].starts_with("scrot"));
    }
}

#[test]
fn a_step_that_says_too_little_or_something_else_is_refused() {
    for (tool, input) in [
        ("computer-act", json!({ "action": "click", "x": 1 })),
        (
            "computer-act",
            json!({ "action": "click", "x": -1, "y": 1 }),
        ),
        ("computer-act", json!({ "action": "fly", "x": 1, "y": 1 })),
        ("computer-act", json!({ "action": "key", "keys": "ctrl+" })),
        ("computer-act", json!({ "action": "key", "keys": "a; rm" })),
        ("computer-run", json!({})),
        ("computer-run", json!({ "command": "a\0b" })),
        ("computer-write-file", json!({ "path": "a" })),
        ("computer-fly", json!({})),
    ] {
        let step = Step::of(tool, &input);
        assert!(
            matches!(step, Err(ComputerError::Invalid(_))),
            "{tool} {input}"
        );
    }
    let named = tools().into_iter().map(|tool| tool.id).collect::<Vec<_>>();
    assert_eq!(named.len(), 7);
}

/// What the bot wrote is an argument, never part of our own command line.
#[tokio::test]
async fn commands_and_files_are_passed_as_they_are() {
    let desktop = desktop(b"out", Some(124));
    let run = Step::Run("echo $(id); 'x".to_owned());
    let answer = take(&desktop, "sbx1", &run).await.unwrap();
    assert!(answer.text.starts_with("Ended after 25 seconds"));
    assert_eq!(answer.data.unwrap()["stdout"], "out");

    let ok = super::test::desktop(b"text", Some(0));
    let write = Step::Write {
        path: "a dir/$(id).txt".to_owned(),
        content: "$(id)".to_owned(),
    };
    take(&ok, "sbx1", &write).await.unwrap();
    let read = Step::Read {
        path: "a dir/$(id).txt".to_owned(),
    };
    let answer = take(&ok, "sbx1", &read).await.unwrap();
    assert_eq!(answer.data.unwrap()["content"], "text");
    {
        let ran = ok.ran.lock().unwrap();
        assert!(!ran[0][2].contains("id"));
        assert_eq!(ran[0][4..], ["a dir/$(id).txt", &BASE64.encode("$(id)")]);
        assert_eq!(ran[1][4], "a dir/$(id).txt");
    }
    assert_eq!(
        desktop.ran.lock().unwrap()[0].join(" "),
        "timeout -k 1 25 /bin/bash -l -c echo $(id); 'x"
    );

    let large = Step::Write {
        path: "a".to_owned(),
        content: "a".repeat(60_001),
    };
    let refused = take(&ok, "sbx1", &large).await;
    assert!(matches!(refused, Err(ComputerError::Failed(_))));
}

/// Not a picture of half a screen, and not one of a desktop that failed.
#[tokio::test]
async fn no_picture_is_better_than_a_broken_one() {
    for desktop in [
        desktop(b"", Some(0)),
        desktop(b"%%%", Some(0)),
        desktop(BASE64.encode("a png").as_bytes(), Some(1)),
        Desktop {
            answers: Ran {
                cut: true,
                ..desktop(BASE64.encode("a png").as_bytes(), Some(0)).answers
            },
            ran: Mutex::default(),
        },
    ] {
        let looked = take(&desktop, "sbx1", &Step::Screen).await;
        assert!(matches!(looked, Err(ComputerError::Failed(_))));
    }
    assert_eq!(
        Step::of("computer-act", &json!({ "action": "key", "keys": "minus" })),
        Ok(Step::Act(Act::Key {
            keys: "minus".to_owned()
        }))
    );
}
