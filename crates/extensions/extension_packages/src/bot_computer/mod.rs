//! A personal bot's own computer: a desktop on a machine of its own, which the
//! bot sees and uses through tools and its owner watches live.
//!
//! The machine has no way out to the network. Sites stay with the bot's
//! browser, whose rules a click by coordinates would pass by. Hosts of
//! computers implement [`port`]; [`e2b`] is the one there is.

pub mod e2b;
pub mod port;
#[cfg(test)]
mod test;
pub mod tools;

pub use e2b::{E2bComputers, E2bConfig};
pub use port::{ComputerError, ComputerHost, Ran, ScreenUse};
pub use tools::{Answer, ComputerTool, PACKAGE_ID, Step, VERSION, take, tools};
