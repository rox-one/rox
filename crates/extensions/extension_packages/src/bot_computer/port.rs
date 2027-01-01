//! What a host of computers does.

use std::future::Future;
use std::time::Duration;
use uuid::Uuid;

/// How wide the screen is, in pixels.
pub const SCREEN_WIDTH: u16 = 1024;
/// How high the screen is, in pixels.
pub const SCREEN_HEIGHT: u16 = 768;

/// Why something was not done with a computer.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum ComputerError {
    /// It is off, and what was on it is gone.
    Gone,
    /// The host runs as many as it may.
    Busy,
    /// The host doesn't answer, or refuses us.
    Unavailable,
    /// The desktop didn't do it; why, for the bot.
    Failed(String),
    /// It was asked for something there is not; what it takes, for the bot.
    Invalid(&'static str),
}

impl std::fmt::Display for ComputerError {
    fn fmt(&self, formatter: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        formatter.write_str(match self {
            Self::Gone => "computer_off: your computer was turned off, and what was on it is gone",
            Self::Busy => {
                "computer_busy: all computers are in use; go on without one or try again later"
            }
            Self::Unavailable => {
                "computer_unavailable: computers can't be reached now; try again later"
            }
            Self::Failed(why) => return write!(formatter, "computer_failed: {why}"),
            Self::Invalid(why) => return write!(formatter, "invalid_input: {why}"),
        })
    }
}

impl std::error::Error for ComputerError {}

/// What a program on the computer came to.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Ran {
    /// What it printed, no more than was asked for.
    pub stdout: Vec<u8>,
    /// What it complained of, no more than was asked for.
    pub stderr: Vec<u8>,
    /// Whether it printed more than that.
    pub cut: bool,
    /// Its exit code; `None` while it, or something it left behind, still ran
    /// when the wait was over.
    pub exit_code: Option<i32>,
}

/// What a link to a screen lets its holder do. The computer itself holds them
/// to it, not the app that shows the screen.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ScreenUse {
    /// Look.
    View,
    /// Look, and use the mouse and keyboard.
    Control,
}

/// A host of computers. Any instance can go on with a computer another one
/// turned on.
pub trait ComputerHost: Send + Sync + 'static {
    /// Turn a computer on, with a desktop and no network, and give its id. It
    /// turns itself off after `lifetime`, whatever happens to us. `request`
    /// names this wish: repeating it makes no second computer.
    fn open(
        &self,
        request: Uuid,
        lifetime: Duration,
    ) -> impl Future<Output = Result<String, ComputerError>> + Send;

    /// Run `program` with `arguments` on the desktop, wait for it up to
    /// `wait`, and keep `most` bytes of each of its outputs.
    fn run(
        &self,
        computer: &str,
        program: &str,
        arguments: &[&str],
        wait: Duration,
        most: usize,
    ) -> impl Future<Output = Result<Ran, ComputerError>> + Send;

    /// Whether it is still on: [`ComputerError::Gone`] when it isn't.
    fn check(&self, computer: &str) -> impl Future<Output = Result<(), ComputerError>> + Send;

    /// A `wss` address that speaks VNC, with the password for `for_use` in its
    /// fragment. No page comes from a computer: its bot could change one, and
    /// it would run in the owner's app, which has a network. A secret: whoever has it sees the screen.
    fn screen(
        &self,
        computer: &str,
        for_use: ScreenUse,
    ) -> impl Future<Output = Result<String, ComputerError>> + Send;

    /// Make every link made so far stop working, open screens included.
    fn end_screens(&self, computer: &str)
    -> impl Future<Output = Result<(), ComputerError>> + Send;

    /// Turn it off. Safe to repeat.
    fn close(&self, computer: &str) -> impl Future<Output = Result<(), ComputerError>> + Send;
}
