//! Brings a Rox setup out of the folder RoxD used to share with another
//! program.
//!
//! Earlier versions kept their settings in `~/.macrod`. The first start that
//! finds Rox's settings there copies them to `~/.roxd`, so the computer stays
//! paired. It only ever copies: the shared folder is left exactly as it was,
//! and files in it that are not Rox's are not taken.

use std::path::{Path, PathBuf};

use harness_id::HarnessId;

use crate::config::{self, Config, HarnessCredentials};
use crate::profiles::{MacrodHome, ProfileName};
use crate::{adopted::store::create_private_dir, private_file};

#[cfg(test)]
mod test;

/// The settings file's name in the shared folder.
const SHARED_CONFIG_FILE: &str = "macrod.toml";
/// Says that the copy was made, so a file deleted here later stays deleted.
const DONE_MARKER: &str = "carried-over";

/// One settings file copied out of the shared folder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CarriedOver {
    /// Where it was, and still is.
    pub from: PathBuf,
    /// The copy RoxD uses from now on.
    pub to: PathBuf,
}

/// Why Rox's settings could not be copied out of the shared folder.
#[derive(Debug, thiserror::Error)]
pub enum CarryOverError {
    /// An earlier RoxD serves the file. Two of them must not serve one pairing.
    #[error(
        "an earlier RoxD is still running with {}; quit it, then start RoxD again",
        path.display()
    )]
    Served {
        /// The settings file it serves.
        path: PathBuf,
    },
    /// Reading the shared folder or writing the copy failed.
    #[error("could not copy the Rox settings from {} to {}", from.display(), to.display())]
    Copy {
        /// The file or folder read.
        from: PathBuf,
        /// Where the copy goes.
        to: PathBuf,
        /// What the filesystem returned.
        #[source]
        source: std::io::Error,
    },
}

/// A settings file in the shared folder that is Rox's and has no counterpart.
struct Candidate {
    from: PathBuf,
    to: PathBuf,
    contents: String,
    harness_id: Option<HarnessId>,
}

/// Copy this user's Rox settings out of the shared folder, if any are left
/// there. Without a home directory there is nothing to do.
pub fn from_shared_folder() -> Result<Vec<CarriedOver>, CarryOverError> {
    let (Ok(home), Some(shared)) = (MacrodHome::locate(), config::shared_directory()) else {
        return Ok(Vec::new());
    };
    let carried = carry_over(&shared, &home)?;
    for file in &carried {
        tracing::info!(
            from = %file.from.display(),
            to = %file.to.display(),
            "copied the Rox settings to RoxD's own folder"
        );
    }
    Ok(carried)
}

/// [`from_shared_folder`] for a command that works without the copy: a
/// failure is only reported.
pub fn from_shared_folder_or_warn() {
    if let Err(error) = from_shared_folder() {
        eprintln!("roxd: {error}");
    }
}

fn carry_over(shared: &Path, home: &MacrodHome) -> Result<Vec<CarriedOver>, CarryOverError> {
    let marker = home.directory().join(DONE_MARKER);
    if marker.exists() {
        return Ok(Vec::new());
    }
    let candidates = candidates(shared, home)?;
    if candidates.is_empty() {
        return Ok(Vec::new());
    }
    for candidate in &candidates {
        match config::is_served(&candidate.from) {
            Ok(false) => {}
            Ok(true) => {
                return Err(CarryOverError::Served {
                    path: candidate.from.clone(),
                });
            }
            Err(source) => return Err(candidate.error(source)),
        }
    }
    for candidate in &candidates {
        copy(shared, home, candidate).map_err(|source| candidate.error(source))?;
    }
    private_file::write(&marker, b"").map_err(|source| CarryOverError::Copy {
        from: shared.to_owned(),
        to: marker.clone(),
        source,
    })?;
    Ok(candidates
        .into_iter()
        .map(|candidate| CarriedOver {
            from: candidate.from,
            to: candidate.to,
        })
        .collect())
}

impl Candidate {
    fn error(&self, source: std::io::Error) -> CarryOverError {
        CarryOverError::Copy {
            from: self.from.clone(),
            to: self.to.clone(),
            source,
        }
    }
}

/// The default settings and every profile in `shared` that are Rox's, load,
/// and are missing in `home`.
fn candidates(shared: &Path, home: &MacrodHome) -> Result<Vec<Candidate>, CarryOverError> {
    let shared_home = MacrodHome::at(shared);
    let profiles = shared_home
        .profiles()
        .map_err(|source| CarryOverError::Copy {
            from: shared.to_owned(),
            to: home.directory().to_owned(),
            source,
        })?;
    let default = (shared.join(SHARED_CONFIG_FILE), home.default_config());
    let profiles = profiles.iter().map(|profile: &ProfileName| {
        (
            shared_home.profile_config(profile),
            home.profile_config(profile),
        )
    });
    Ok(std::iter::once(default)
        .chain(profiles)
        .filter(|(_, to)| !to.exists())
        .filter_map(|(from, to)| {
            let contents = std::fs::read_to_string(&from).ok()?;
            // Refuses another program's file, and one with settings that moved
            // to the web, which only the other program still writes.
            let config = Config::parse(&from, &contents).ok()?;
            Some(Candidate {
                harness_id: config
                    .credentials
                    .filter(HarnessCredentials::is_valid)
                    .map(|credentials| credentials.harness_id),
                from,
                to,
                contents,
            })
        })
        .collect())
}

/// Copy one pairing: the sessions recorded for it first, the settings last,
/// because a settings file that exists is not looked at again.
fn copy(shared: &Path, home: &MacrodHome, candidate: &Candidate) -> std::io::Result<()> {
    if let Some(harness_id) = candidate.harness_id {
        let sessions = Path::new("adopted")
            .join(harness_id.to_string())
            .join("sessions");
        copy_sessions(&shared.join(&sessions), &home.directory().join(&sessions))?;
    }
    if let Some(parent) = candidate.to.parent() {
        create_private_dir(parent)?;
    }
    write_new(&candidate.to, candidate.contents.as_bytes())
}

fn copy_sessions(from: &Path, to: &Path) -> std::io::Result<()> {
    let entries = match std::fs::read_dir(from) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error),
    };
    create_private_dir(to)?;
    for entry in entries {
        let entry = entry?;
        if entry.file_type()?.is_file() {
            write_new(&to.join(entry.file_name()), &std::fs::read(entry.path())?)?;
        }
    }
    Ok(())
}

/// Write `path` unless it is there: another RoxD may be copying as well.
fn write_new(path: &Path, contents: &[u8]) -> std::io::Result<()> {
    match private_file::write_new(path, contents) {
        Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists => Ok(()),
        written => written,
    }
}
