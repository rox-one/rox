use std::os::unix::fs::PermissionsExt;

/// Runs the teardown with stand-ins for every command it calls, so nothing on
/// this machine is stopped. Returns the commands it ran as root.
fn commands_as_root(nix_is_a_mount: bool) -> String {
    let dir = tempfile::tempdir().unwrap();
    let log = dir.path().join("log");
    std::fs::write(&log, "").unwrap();
    let mountpoint = format!("exit {}", i32::from(!nix_is_a_mount));
    for (name, body) in [
        ("sudo", r#"echo "$*" >> "$LOG""#),
        ("mountpoint", mountpoint.as_str()),
        ("sync", ""),
    ] {
        let path = dir.path().join(name);
        std::fs::write(&path, format!("#!/bin/sh\n{body}\n")).unwrap();
        std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o755)).unwrap();
    }
    let output = std::process::Command::new("/bin/bash")
        .args(["-c", include_str!("../teardown_nix.sh")])
        .env("PATH", dir.path())
        .env("LOG", &log)
        .output()
        .unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stderr)
    );
    std::fs::read_to_string(log).unwrap()
}

/// `fuser -m` means the whole file system. Where /nix is a folder on the root
/// one, as on a GitHub-hosted machine, it kills the runner and loses the logs.
#[test]
fn a_nix_folder_on_the_root_disk_kills_no_process() {
    let commands = commands_as_root(false);
    assert!(commands.contains("pkill -x nix-daemon"), "{commands}");
    assert!(!commands.contains("fuser"), "{commands}");
}

#[test]
fn a_nix_cache_volume_is_freed_for_its_unmount() {
    let commands = commands_as_root(true);
    assert!(commands.contains("fuser -km /nix"), "{commands}");
}
