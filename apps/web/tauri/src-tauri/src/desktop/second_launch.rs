//! Hands a second launch of the macOS Chromium app to the running one.
//!
//! Chromium lets one process use a profile, so its start fails in a second
//! copy. Tauri starts it before any plugin, and the single-instance plugin
//! never gets to pass the launch on. This does it in the plugin's place. Other
//! platforms build on wry, which starts in a second copy too.

use std::io::{self, Write};
use std::os::unix::net::UnixStream;
use std::path::{Path, PathBuf};

#[cfg(test)]
mod test;

/// Where tauri-plugin-single-instance 2.3 listens on macOS.
pub(crate) fn socket_path(identifier: &str) -> PathBuf {
    PathBuf::from(format!(
        "/tmp/{}_si.sock",
        identifier.replace(['.', '-'], "_")
    ))
}

/// Exits when the start failed because another Rox runs, which then shows its
/// window. Returns when it failed for another reason or nothing answers.
#[cfg(all(target_os = "macos", feature = "cef"))]
pub(crate) fn hand_over(error: &tauri::Error, identifier: &str) {
    // The engine's own failure. Later ones come after this process listens on
    // the socket itself.
    if !matches!(error, tauri::Error::Runtime(_)) {
        return;
    }
    match notify(&socket_path(identifier)) {
        Ok(()) => {
            tracing::info!("Rox is already running; handed this launch to it");
            std::process::exit(0);
        }
        Err(error) => tracing::warn!(%error, "no running Rox took this launch"),
    }
}

/// Sends the plugin's message, `<directory>\0\0<arguments>`, with both empty:
/// Chromium has passed on a link by now, and Rox reads nothing else from it.
pub(crate) fn notify(socket: &Path) -> io::Result<()> {
    UnixStream::connect(socket)?.write_all(b"\0\0")
}
