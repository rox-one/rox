//! Reopens the desktop window where the user left it.
//!
//! Without this, every launch creates the window at the `tauri.conf.json`
//! default size wherever the OS places it. The plugin restores the saved
//! geometry when the window is created and keeps it updated from move/resize
//! events; the saved position is only reused when it still lands on a
//! connected monitor.

use tauri::plugin::TauriPlugin;
use tauri::utils::config::WindowConfig;
use tauri::{AppHandle, LogicalSize, Runtime, WebviewWindow};
use tauri_plugin_window_state::{AppHandleExt, Builder, StateFlags};

#[cfg(test)]
mod test;

/// Decorations are fixed by `tauri.conf.json` and visibility is never toggled,
/// so only geometry is persisted. Restoring `VISIBLE` would also re-show and
/// refocus the window on every launch.
const FLAGS: StateFlags = StateFlags::SIZE
    .union(StateFlags::POSITION)
    .union(StateFlags::MAXIMIZED)
    .union(StateFlags::FULLSCREEN);

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    Builder::new().with_state_flags(FLAGS).build()
}

/// The plugin only writes to disk on `RunEvent::Exit`. The native updater's
/// restart path exits the process before that event, so persist as soon as
/// quitting is requested; a later `Exit` write is harmless.
pub fn save<R: Runtime>(app: &AppHandle<R>) {
    if let Err(error) = app.save_window_state(FLAGS) {
        tracing::warn!(error = ?error, "failed to save window state");
    }
}

/// Grows a window restored below its configured minimum size. macOS holds only
/// the user's own resizing to that minimum, not the size the plugin restores,
/// so a size saved before there was a minimum would come back on every launch.
/// The grown window is centered, as it may not fit where the small one was.
pub(crate) fn grow_to_minimum<R: Runtime>(
    window: &WebviewWindow<R>,
    config: &WindowConfig,
) -> tauri::Result<()> {
    let size = window.inner_size()?.to_logical(window.scale_factor()?);
    let Some(size) = grown_to_minimum(size, config) else {
        return Ok(());
    };
    window.set_size(size)?;
    window.center()
}

/// The size to give a window of `size`, or `None` when it is large enough.
fn grown_to_minimum(size: LogicalSize<f64>, config: &WindowConfig) -> Option<LogicalSize<f64>> {
    let grown = LogicalSize::new(
        size.width.max(config.min_width.unwrap_or_default()),
        size.height.max(config.min_height.unwrap_or_default()),
    );
    (grown != size).then_some(grown)
}
