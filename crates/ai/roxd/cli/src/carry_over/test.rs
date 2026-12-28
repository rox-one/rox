use super::*;
use crate::config::owner::test::{OTHER_CURRENT, OTHER_WITH_IDENTITY};

const HARNESS: &str = "00000000-0000-0000-0000-0000004a125a";

const ROX_CONFIG: &str = r#"
# https://app.rox.one
[credentials]
harness_id = "00000000-0000-0000-0000-0000004a125a"
token = "mhns_rox"

[workspace]
path = "/work/project"
"#;

struct Computer {
    user: tempfile::TempDir,
}

impl Computer {
    fn new() -> Self {
        Self {
            user: tempfile::tempdir().expect("user"),
        }
    }

    fn with(files: &[(&str, &str)]) -> Self {
        let computer = Self::new();
        for (path, contents) in files {
            computer.write(path, contents);
        }
        computer
    }

    fn path(&self, path: &str) -> PathBuf {
        self.user.path().join(path)
    }

    fn write(&self, path: &str, contents: &str) {
        let path = self.path(path);
        std::fs::create_dir_all(path.parent().expect("parent")).expect("folder");
        std::fs::write(path, contents).expect("file");
    }

    fn read(&self, path: &str) -> String {
        std::fs::read_to_string(self.path(path)).expect("file")
    }

    fn start(&self) -> Result<Vec<CarriedOver>, CarryOverError> {
        carry_over(&self.path(".macrod"), &MacrodHome::at(&self.path(".roxd")))
    }

    /// Every file under `folder` with its contents, sorted.
    fn files(&self, folder: &str) -> Vec<(PathBuf, Vec<u8>)> {
        let mut found = Vec::new();
        let mut folders = vec![self.path(folder)];
        while let Some(folder) = folders.pop() {
            for entry in std::fs::read_dir(folder).expect("folder") {
                let path = entry.expect("entry").path();
                if path.is_dir() {
                    folders.push(path);
                } else {
                    let contents = std::fs::read(&path).expect("file");
                    found.push((path, contents));
                }
            }
        }
        found.sort();
        found
    }
}

#[test]
fn a_rox_setup_is_copied_and_the_shared_folder_stays_as_it_was() {
    let session = format!("adopted/{HARNESS}/sessions/one.json");
    let computer = Computer::with(&[
        (".macrod/macrod.toml", ROX_CONFIG),
        (".macrod/profiles/work.toml", ROX_CONFIG),
        (&format!(".macrod/{session}"), "{}"),
    ]);
    let before = computer.files(".macrod");

    let carried = computer.start().expect("carry over");

    assert_eq!(
        carried,
        [
            CarriedOver {
                from: computer.path(".macrod/macrod.toml"),
                to: computer.path(".roxd/roxd.toml"),
            },
            CarriedOver {
                from: computer.path(".macrod/profiles/work.toml"),
                to: computer.path(".roxd/profiles/work.toml"),
            },
        ]
    );
    assert_eq!(computer.read(".roxd/roxd.toml"), ROX_CONFIG);
    assert_eq!(computer.read(".roxd/profiles/work.toml"), ROX_CONFIG);
    assert_eq!(computer.read(&format!(".roxd/{session}")), "{}");
    assert_eq!(computer.files(".macrod"), before);
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt as _;
        let mode = |path: &str| {
            std::fs::metadata(computer.path(path))
                .expect("metadata")
                .permissions()
                .mode()
                & 0o777
        };
        assert_eq!(mode(".roxd"), 0o700);
        assert_eq!(mode(".roxd/roxd.toml"), 0o600);
        assert_eq!(mode(".roxd/profiles/work.toml"), 0o600);
    }
}

#[test]
fn another_programs_setup_is_neither_copied_nor_touched() {
    for other in [OTHER_CURRENT, OTHER_WITH_IDENTITY, "not toml ["] {
        let computer = Computer::with(&[
            (".macrod/macrod.toml", other),
            (".macrod/profiles/work.toml", other),
        ]);
        let before = computer.files(".macrod");

        assert_eq!(computer.start().expect("carry over"), []);

        assert_eq!(computer.files(".macrod"), before);
        assert!(!computer.path(".roxd").exists());
    }
}

#[test]
fn a_rox_profile_beside_another_programs_file_is_copied_alone() {
    let computer = Computer::with(&[
        (".macrod/macrod.toml", OTHER_CURRENT),
        (".macrod/profiles/rox.toml", ROX_CONFIG),
    ]);

    let carried = computer.start().expect("carry over");

    assert_eq!(carried.len(), 1);
    assert_eq!(computer.read(".roxd/profiles/rox.toml"), ROX_CONFIG);
    assert!(!computer.path(".roxd/roxd.toml").exists());
}

#[test]
fn a_file_already_in_the_own_folder_is_kept() {
    let computer = Computer::with(&[
        (".macrod/macrod.toml", ROX_CONFIG),
        (".roxd/roxd.toml", "# mine"),
    ]);

    assert_eq!(computer.start().expect("carry over"), []);

    assert_eq!(computer.read(".roxd/roxd.toml"), "# mine");
}

#[test]
fn a_setup_deleted_after_the_copy_stays_deleted() {
    let computer = Computer::with(&[(".macrod/macrod.toml", ROX_CONFIG)]);
    computer.start().expect("carry over");
    std::fs::remove_file(computer.path(".roxd/roxd.toml")).expect("delete");

    assert_eq!(computer.start().expect("second start"), []);

    assert!(!computer.path(".roxd/roxd.toml").exists());
}

#[test]
fn nothing_is_copied_while_an_earlier_roxd_serves_the_file() {
    let computer = Computer::with(&[
        (".macrod/macrod.toml", ROX_CONFIG),
        (".macrod/profiles/work.toml", ROX_CONFIG),
    ]);
    let running = config::lock(&computer.path(".macrod/profiles/work.toml")).expect("lock");

    let error = computer.start().expect_err("still served");

    assert!(matches!(error, CarryOverError::Served { .. }));
    assert!(!computer.path(".roxd").exists());

    drop(running);
    assert_eq!(computer.start().expect("after it quit").len(), 2);
}

#[test]
fn another_program_running_does_not_hold_the_copy_up() {
    let computer = Computer::with(&[
        (".macrod/macrod.toml", OTHER_CURRENT),
        (".macrod/profiles/rox.toml", ROX_CONFIG),
    ]);
    let _running = config::lock(&computer.path(".macrod/macrod.toml")).expect("lock");

    assert_eq!(computer.start().expect("carry over").len(), 1);
}

#[test]
fn a_computer_without_the_shared_folder_gets_no_files() {
    let computer = Computer::new();

    assert_eq!(computer.start().expect("carry over"), []);

    assert!(!computer.path(".roxd").exists());
}
