//! Finds and removes the background service of versions up to 2.6.0.
//!
//! It keeps running beside the new one, because it has another name. That name
//! is also the other program's, so a service is only touched when it starts
//! `roxd` ([`roxd_core::service_unit::earlier`]).

use roxd_core::service_unit::ServiceProfile;
#[cfg(any(target_os = "macos", target_os = "linux", windows))]
use roxd_core::service_unit::earlier;

#[cfg(unix)]
use std::path::{Path, PathBuf};

#[cfg(unix)]
use crate::mcp_setup;

/// The earlier service's name, when one that starts `roxd` is installed.
pub(super) fn installed(profile: Option<&ServiceProfile>) -> Option<String> {
    platform::installed(profile)
}

/// Stop and remove the earlier service, if one that starts `roxd` is
/// installed. Returns its name.
pub(super) fn remove(profile: Option<&ServiceProfile>) -> rootcause::Result<Option<String>> {
    platform::remove(profile)
}

/// A service file under `root`, when it starts `roxd`. A linked file belongs
/// to whoever made the link, such as Home Manager, and is not RoxD's to remove.
#[cfg(unix)]
pub(super) struct ServiceFile {
    root: PathBuf,
    path: PathBuf,
}

#[cfg(unix)]
impl ServiceFile {
    pub(super) fn find(
        root: &Path,
        relative: &Path,
        starts_roxd: fn(&str) -> bool,
    ) -> Option<Self> {
        let path = root.join(relative);
        let contents = mcp_setup::fs::read_regular_file_if_exists_under(root, &path)
            .inspect_err(|error| {
                tracing::debug!(%error, path = %path.display(), "left a service file alone");
            })
            .ok()??;
        starts_roxd(&contents).then(|| Self {
            root: root.to_owned(),
            path,
        })
    }

    pub(super) fn delete(&self) -> std::io::Result<()> {
        mcp_setup::fs::remove_regular_file_under(&self.root, &self.path).map(|_| ())
    }
}

#[cfg(target_os = "macos")]
mod platform {
    use std::process::Command;

    use rootcause::prelude::ResultExt as _;

    use super::{ServiceFile, ServiceProfile, earlier};
    use crate::mcp_server::ipc::user_home_dir;

    fn find(profile: Option<&ServiceProfile>) -> Option<ServiceFile> {
        ServiceFile::find(
            &user_home_dir()?,
            &earlier::launchd_plist_relative_path(profile),
            earlier::plist_starts_roxd,
        )
    }

    pub(super) fn installed(profile: Option<&ServiceProfile>) -> Option<String> {
        find(profile).map(|_| earlier::launchd_label(profile))
    }

    pub(super) fn remove(profile: Option<&ServiceProfile>) -> rootcause::Result<Option<String>> {
        let Some(file) = find(profile) else {
            return Ok(None);
        };
        let uid = rustix::process::geteuid().as_raw();
        // Fails when it is not loaded, which is what this is for.
        let _ = Command::new("launchctl")
            .args(earlier::launchctl_bootout_args(uid, profile))
            .output();
        let label = earlier::launchd_label(profile);
        file.delete()
            .context(format!("could not remove the earlier LaunchAgent {label}"))?;
        Ok(Some(label))
    }
}

#[cfg(target_os = "linux")]
mod platform {
    use rootcause::prelude::ResultExt as _;

    use super::{ServiceFile, ServiceProfile, earlier};
    use crate::service_unit::{linux_config_root, run_systemctl};

    fn find(profile: Option<&ServiceProfile>) -> Option<ServiceFile> {
        ServiceFile::find(
            &linux_config_root()?,
            &earlier::systemd_unit_relative_path(profile),
            earlier::systemd_unit_starts_roxd,
        )
    }

    pub(super) fn installed(profile: Option<&ServiceProfile>) -> Option<String> {
        find(profile).map(|_| earlier::systemd_unit_name(profile))
    }

    pub(super) fn remove(profile: Option<&ServiceProfile>) -> rootcause::Result<Option<String>> {
        let Some(file) = find(profile) else {
            return Ok(None);
        };
        let name = earlier::systemd_unit_name(profile);
        // Without a user systemd nothing runs, and the file is all there is.
        let _ = run_systemctl(&earlier::systemctl_disable_now_args(profile));
        file.delete()
            .context(format!("could not remove the earlier systemd unit {name}"))?;
        let _ = run_systemctl(&roxd_core::service_unit::systemctl_daemon_reload_args());
        Ok(Some(name))
    }
}

#[cfg(windows)]
mod platform {
    use std::process::Command;

    use rootcause::prelude::ResultExt as _;

    use super::{ServiceProfile, earlier};

    pub(super) fn installed(profile: Option<&ServiceProfile>) -> Option<String> {
        let output = Command::new("schtasks")
            .args(earlier::schtasks_query_xml_args(profile))
            .output()
            .ok()
            .filter(|output| output.status.success())?;
        // The XML can come as UTF-16; every part looked for is ASCII.
        let bytes: Vec<u8> = output
            .stdout
            .into_iter()
            .filter(|byte| *byte != 0)
            .collect();
        earlier::task_xml_starts_roxd(&String::from_utf8_lossy(&bytes))
            .then(|| earlier::windows_task_name(profile))
    }

    pub(super) fn remove(profile: Option<&ServiceProfile>) -> rootcause::Result<Option<String>> {
        let Some(name) = installed(profile) else {
            return Ok(None);
        };
        // Deleting a task does not stop it. This fails when it is not running.
        let _ = Command::new("schtasks")
            .args(earlier::schtasks_end_args(profile))
            .output();
        let output = Command::new("schtasks")
            .args(earlier::schtasks_delete_args(profile))
            .output()
            .context("failed to execute schtasks")?;
        if !output.status.success() {
            rootcause::bail!(
                "`schtasks /Delete` failed for the earlier task `{name}`: {}",
                String::from_utf8_lossy(&output.stderr).trim()
            );
        }
        Ok(Some(name))
    }
}

#[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
mod platform {
    use super::ServiceProfile;

    pub(super) fn installed(_profile: Option<&ServiceProfile>) -> Option<String> {
        None
    }

    pub(super) fn remove(_profile: Option<&ServiceProfile>) -> rootcause::Result<Option<String>> {
        Ok(None)
    }
}
