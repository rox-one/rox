//! The background service as versions up to 2.6.0 installed it.
//!
//! They used the names of the program RoxD grew out of, so a service found
//! under one of these names may belong to either. Only the program it starts
//! tells them apart: RoxD's own is called `roxd`. The other program's service
//! must never be stopped or removed.

use std::path::PathBuf;

use super::ServiceProfile;

#[cfg(test)]
mod test;

/// `launchd` label earlier versions used.
#[must_use]
pub fn launchd_label(profile: Option<&ServiceProfile>) -> String {
    match profile {
        Some(profile) => format!("com.macro.macrod.{profile}"),
        None => "com.macro.macrod".to_owned(),
    }
}

/// Relative path under `$HOME` of the earlier LaunchAgent plist.
#[must_use]
pub fn launchd_plist_relative_path(profile: Option<&ServiceProfile>) -> PathBuf {
    PathBuf::from("Library")
        .join("LaunchAgents")
        .join(format!("{}.plist", launchd_label(profile)))
}

/// Whether a LaunchAgent plist starts `roxd service`.
#[must_use]
pub fn plist_starts_roxd(plist: &str) -> bool {
    plist.contains(
        "/roxd</string>\n        <string>service</string>\n        <string>--ignore-stdin-eof</string>",
    )
}

/// `launchctl bootout` arguments that stop the earlier LaunchAgent.
#[must_use]
pub fn launchctl_bootout_args(uid: u32, profile: Option<&ServiceProfile>) -> Vec<String> {
    vec![
        "bootout".to_owned(),
        format!("gui/{uid}/{}", launchd_label(profile)),
    ]
}

/// `systemd --user` unit name earlier versions used.
#[must_use]
pub fn systemd_unit_name(profile: Option<&ServiceProfile>) -> String {
    match profile {
        Some(profile) => format!("macrod-{profile}.service"),
        None => "macrod.service".to_owned(),
    }
}

/// Relative path under `$XDG_CONFIG_HOME` of the earlier unit file.
#[must_use]
pub fn systemd_unit_relative_path(profile: Option<&ServiceProfile>) -> PathBuf {
    PathBuf::from("systemd")
        .join("user")
        .join(systemd_unit_name(profile))
}

/// Whether a systemd unit starts `roxd service`.
#[must_use]
pub fn systemd_unit_starts_roxd(unit: &str) -> bool {
    unit.lines().any(|line| {
        line.starts_with("ExecStart=\"") && line.contains("/roxd\" service --ignore-stdin-eof")
    })
}

/// `systemctl --user disable --now` arguments for the earlier unit.
#[must_use]
pub fn systemctl_disable_now_args(profile: Option<&ServiceProfile>) -> Vec<String> {
    vec![
        "--user".to_owned(),
        "disable".to_owned(),
        "--now".to_owned(),
        systemd_unit_name(profile),
    ]
}

/// Scheduled Task name earlier versions used.
#[must_use]
pub fn windows_task_name(profile: Option<&ServiceProfile>) -> String {
    match profile {
        Some(profile) => format!("Macrod-{profile}"),
        None => "Macrod".to_owned(),
    }
}

/// `schtasks /Query` arguments that print the earlier task's definition.
#[must_use]
pub fn schtasks_query_xml_args(profile: Option<&ServiceProfile>) -> Vec<String> {
    vec![
        "/Query".to_owned(),
        "/TN".to_owned(),
        windows_task_name(profile),
        "/XML".to_owned(),
    ]
}

/// Whether a Scheduled Task definition, as `schtasks` prints it, starts
/// `roxd service`.
#[must_use]
pub fn task_xml_starts_roxd(xml: &str) -> bool {
    let xml = xml.to_ascii_lowercase();
    xml.contains("\\roxd.exe</command>") && xml.contains("<arguments>service --ignore-stdin-eof")
}

/// `schtasks /End` arguments that stop the running earlier task.
#[must_use]
pub fn schtasks_end_args(profile: Option<&ServiceProfile>) -> Vec<String> {
    vec![
        "/End".to_owned(),
        "/TN".to_owned(),
        windows_task_name(profile),
    ]
}

/// `schtasks /Delete` arguments for the earlier task.
#[must_use]
pub fn schtasks_delete_args(profile: Option<&ServiceProfile>) -> Vec<String> {
    vec![
        "/Delete".to_owned(),
        "/F".to_owned(),
        "/TN".to_owned(),
        windows_task_name(profile),
    ]
}
