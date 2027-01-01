//! The Connect protocol's stream: a flag, a length, and JSON, again and again.

use super::{ComputerError, decoded};
use serde::Deserialize;
use serde_json::Value;

/// The flag of the last frame, which says how the call ended.
const END_OF_STREAM: u8 = 2;

/// Flag and length.
const HEADER: usize = 5;

/// The largest frame read.
const MOST_OF_A_FRAME: usize = 8 * 1024 * 1024;

/// A frame with `message`.
pub(super) fn request(message: &Value) -> Vec<u8> {
    let message = message.to_string().into_bytes();
    let length = u32::try_from(message.len()).unwrap_or(u32::MAX);
    let mut frame = vec![0];
    frame.extend_from_slice(&length.to_be_bytes());
    frame.extend_from_slice(&message);
    frame
}

/// What happened to a program.
pub(super) enum RunEvent {
    Printed { stdout: Vec<u8>, stderr: Vec<u8> },
    Ended { exit_code: i32 },
    Other,
}

#[derive(Deserialize)]
struct Message {
    event: Option<Event>,
}

#[derive(Deserialize)]
struct Event {
    data: Option<Data>,
    end: Option<End>,
}

#[derive(Deserialize)]
struct Data {
    stdout: Option<String>,
    stderr: Option<String>,
}

/// Zero is left out, as the protocol does with every default.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct End {
    #[serde(default)]
    exit_code: i32,
}

/// What came so far and isn't read yet.
#[derive(Default)]
pub(super) struct Frames(Vec<u8>);

impl Frames {
    pub(super) fn add(&mut self, bytes: &[u8]) {
        self.0.extend_from_slice(bytes);
    }

    /// The next whole frame's event; `None` until more came.
    pub(super) fn next(&mut self) -> Result<Option<RunEvent>, ComputerError> {
        let Some((&[flag, a, b, c, d], rest)) = self.0.split_first_chunk::<HEADER>() else {
            return Ok(None);
        };
        let length = usize::try_from(u32::from_be_bytes([a, b, c, d])).unwrap_or(usize::MAX);
        if length > MOST_OF_A_FRAME {
            tracing::error!(length, "a computer sent too large a frame");
            return Err(ComputerError::Unavailable);
        }
        let Some(message) = rest.get(..length) else {
            return Ok(None);
        };
        let event = if flag & END_OF_STREAM == 0 {
            read(message)
        } else {
            // A program that ran ended in a frame before this one.
            tracing::error!("a computer didn't run a program");
            Err(ComputerError::Failed("the program didn't start".to_owned()))
        };
        self.0.drain(..HEADER + length);
        event.map(Some)
    }
}

fn read(message: &[u8]) -> Result<RunEvent, ComputerError> {
    let message: Message = serde_json::from_slice(message).map_err(|_| {
        tracing::error!("a computer's answer is unreadable");
        ComputerError::Unavailable
    })?;
    Ok(match message.event {
        Some(Event { end: Some(end), .. }) => RunEvent::Ended {
            exit_code: end.exit_code,
        },
        Some(Event {
            data: Some(data), ..
        }) => RunEvent::Printed {
            stdout: decoded(data.stdout.as_deref())?,
            stderr: decoded(data.stderr.as_deref())?,
        },
        _ => RunEvent::Other,
    })
}
