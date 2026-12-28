use super::*;

const COMPOSE: &str = "services: {}\n";

/// A set of two files in `directory`.
fn write_set(directory: &Path, version: &str, secret: &str) {
    std::fs::create_dir_all(directory).unwrap();
    std::fs::write(directory.join("compose.json"), COMPOSE).unwrap();
    std::fs::write(directory.join("resources.json"), "{}").unwrap();
    let sum = |name: &str| checksum(&directory.join(name)).unwrap();
    let manifest = serde_json::json!({
        "schema": 1, "version": version, "project": "rox-local",
        "composeFiles": ["compose.json"], "resources": "resources.json",
        "gateway": { "image": "caddy", "network": "services" },
        "secrets": { "values": { secret: "hex" } },
        "files": {
            "compose.json": sum("compose.json"),
            "resources.json": sum("resources.json"),
        },
    });
    std::fs::write(directory.join(bundle::FILE_NAME), manifest.to_string()).unwrap();
}

struct Computer {
    directory: tempfile::TempDir,
    files: Files,
    installer: Installer,
}

fn computer() -> Computer {
    let directory = tempfile::tempdir().unwrap();
    let files = Files::new(directory.path().join("home"));
    Computer {
        installer: Installer::new(files.clone()),
        directory,
        files,
    }
}

impl Computer {
    fn set(&self, version: &str, secret: &str) -> FoundSet {
        let directory = self.directory.path().join(version);
        write_set(&directory, version, secret);
        FoundSet::open(&directory).unwrap()
    }

    fn installed_version(&self) -> String {
        let text = read(self.files.bundle_directory().join(bundle::FILE_NAME)).unwrap();
        Bundle::parse(&text.unwrap()).unwrap().version
    }
}

#[test]
fn a_changed_missing_or_unlisted_file_is_refused() {
    let directory = tempfile::tempdir().unwrap();
    let set = directory.path();
    let refusal = || match FoundSet::open(set) {
        Err(InstallError::Damaged(what)) => what,
        other => panic!("{other:?}"),
    };
    write_set(set, "1", "ROXD_A");
    std::fs::write(set.join("compose.json"), "services: { x: {} }").unwrap();
    assert_eq!(refusal(), "compose.json has changed");
    std::fs::remove_file(set.join("compose.json")).unwrap();
    assert_eq!(refusal(), "compose.json is missing");

    write_set(set, "1", "ROXD_A");
    let manifest = set.join(bundle::FILE_NAME);
    let text = std::fs::read_to_string(&manifest).unwrap();
    let other = text.replace(
        "\"composeFiles\":[",
        "\"composeFiles\":[\"../../elsewhere.yml\",",
    );
    assert_ne!(other, text);
    std::fs::write(&manifest, other).unwrap();
    assert_eq!(refusal(), "../../elsewhere.yml is not listed");
}

#[test]
fn a_newer_set_takes_the_place_and_the_older_one_can_come_back() {
    let computer = computer();
    let (one, two) = (computer.set("1.0", "ROXD_A"), computer.set("2.0", "ROXD_A"));
    let mounts = |computer: &Computer| computer.files.bundle_directory();
    computer.installer.make_secrets(&one).unwrap();
    computer.installer.place(&one).unwrap();
    assert_eq!(computer.installed_version(), "1.0");
    let first = mounts(&computer);
    computer.installer.place(&two).unwrap();
    assert_eq!(computer.installed_version(), "2.0");
    // Mounted files have another path, so Compose replaces their containers.
    assert_ne!(mounts(&computer), first);
    computer.installer.place(&one).unwrap();
    assert_eq!(computer.installed_version(), "1.0");

    let changed = computer.directory.path().join("other");
    write_set(&changed, "1.0", "ROXD_OTHER");
    let changed = FoundSet::open(&changed).unwrap();
    let refused = computer.installer.place(&changed);
    assert!(matches!(refused, Err(InstallError::OtherContents(version)) if version == "1.0"));

    computer.installer.place(&two).unwrap();
    computer.installer.remove_sets_except(Some("2.0")).unwrap();
    let kept = |version| computer.files.version_directory(version).1.exists();
    assert_eq!([kept("1.0"), kept("2.0")], [false, true]);
    assert!(
        read(computer.files.bundle_link().join(bundle::FILE_NAME))
            .unwrap()
            .is_some()
    );

    computer.installer.forget().unwrap();
    computer.installer.forget().unwrap();
    assert!(!kept("2.0"));
    assert!(
        read(computer.files.bundle_link().join(bundle::FILE_NAME))
            .unwrap()
            .is_none()
    );
    assert!(computer.files.secrets_file().exists());
}

#[test]
fn a_later_set_adds_its_secrets_and_changes_none() {
    let computer = computer();
    let path = computer.files.secrets_file();
    let text = || std::fs::read_to_string(&path).unwrap();
    let value = |text: &str, name: &str| {
        let line = text
            .lines()
            .find(|line| line.starts_with(&format!("{name}=")));
        line.unwrap().to_owned()
    };
    computer
        .installer
        .make_secrets(&computer.set("1", "ROXD_A"))
        .unwrap();
    let first = text();
    std::fs::write(&path, format!("{first}ROXD_OWN_MODEL_KEY=mine\n")).unwrap();
    computer
        .installer
        .make_secrets(&computer.set("2", "ROXD_B"))
        .unwrap();
    let second = text();
    assert_eq!(value(&second, "ROXD_A"), value(&first, "ROXD_A"));
    assert!(second.contains("ROXD_OWN_MODEL_KEY=mine\n"));
    assert!(second.contains("ROXD_B="));
    assert!(second.starts_with(SECRETS_NOTE));
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt as _;
        let mode = std::fs::metadata(&path).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }
}

#[test]
fn an_empty_value_counts_as_missing_and_is_replaced_once() {
    let made = BTreeMap::from([("ROXD_A".to_owned(), "one\ntwo\n".to_owned())]);
    let text = "# ROXD_A=note\nROXD_A=\nROXD_B=\"b\"\n";
    assert_eq!(assigned(text), BTreeSet::from(["ROXD_B".to_owned()]));
    assert_eq!(
        with_values(text, &made),
        "# ROXD_A=note\nROXD_B=\"b\"\nROXD_A=\"one\\ntwo\"\n"
    );
}

#[test]
fn a_port_in_use_is_noticed() {
    let taken = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).unwrap();
    let port = taken.local_addr().unwrap().port();
    assert!(!port_is_free(port));
    drop(taken);
    assert!(port_is_free(port));
}

#[test]
fn compose_versions_are_compared_as_numbers() {
    assert_eq!(major_minor("v2.40.1-desktop.1"), Some((2, 40)));
    assert_eq!(major_minor("5.8.1"), Some((5, 8)));
    assert_eq!(major_minor("dev"), None);
    assert!(major_minor("2.9.0").unwrap() < COMPOSE_AT_LEAST);
}
