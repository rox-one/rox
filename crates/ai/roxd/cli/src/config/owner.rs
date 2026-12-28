//! Whose settings file this is.
//!
//! `~/.macrod` is shared: the program roxd grew out of keeps its own
//! `macrod.toml` there, with the address of its servers and a credential for
//! them. Serving that file would connect to those servers with that
//! credential, or send the credential to Rox, and setting this computer up
//! would edit it. Nothing in the file names its owner outright, so roxd asks
//! for proof and leaves everything else alone.

use std::path::{Path, PathBuf};

#[cfg(test)]
mod test;

/// The folder both programs keep their settings in.
const SHARED_DIRECTORY: &str = ".macrod";
/// The addresses a file may set under `[macro]`.
const ADDRESSES: [&str; 4] = ["api_url", "storage_url", "web_url", "egress_url"];
/// The two addresses the credential is sent to.
const CREDENTIAL_ADDRESSES: [&str; 2] = ["api_url", "storage_url"];

/// A settings file roxd neither serves nor changes.
#[derive(Debug, thiserror::Error)]
#[error(
    "{} is not a Rox settings file: {reason}. RoxD did not start and left the file as it is. \
     To use Rox on this computer, run `roxd --profile rox`, which keeps its settings in a \
     file of its own",
    path.display()
)]
pub struct ForeignConfig {
    /// The file.
    pub path: PathBuf,
    /// What gave it away.
    pub reason: ForeignReason,
}

/// Why a settings file is not taken for Rox's.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum ForeignReason {
    /// An address under `[macro]` is another program's.
    #[error("it connects to the servers of another program")]
    OtherServers,
    /// It lies in the shared folder and nothing in it points to Rox.
    #[error(
        "another program uses this folder too, and the file does not say which servers it is \
         for (`api_url` and `storage_url` under [macro])"
    )]
    Unproven,
}

/// When a file without a foreign address still has to show it is Rox's.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Proof {
    /// In the shared folder. Elsewhere somebody named the file to roxd.
    WhereShared,
    /// Always: roxd came across the file by itself.
    Always,
}

/// Refuse the settings file at `path`, whose text is `raw` and which parsed to
/// `table`, unless it is Rox's.
///
/// Anywhere, a file with an address of the other program's is refused. Where `proof` is
/// needed, a file also has to show it is Rox's: it names the servers its
/// credential goes to, or carries a Rox address and none of the other's. The
/// template roxd creates files from has such an address in its comments.
pub(super) fn check(
    path: &Path,
    raw: &str,
    table: &toml::Table,
    proof: Proof,
) -> Result<(), ForeignConfig> {
    let foreign = |reason| {
        Err(ForeignConfig {
            path: path.to_owned(),
            reason,
        })
    };
    let address = |key: &str| table.get("macro")?.get(key)?.as_str();
    if ADDRESSES
        .into_iter()
        .filter_map(address)
        .any(names_other_servers)
    {
        return foreign(ForeignReason::OtherServers);
    }
    let says_where_it_connects = CREDENTIAL_ADDRESSES
        .into_iter()
        .all(|key| address(key).is_some());
    let shows_its_owner = says_where_it_connects || (names_rox(raw) && !names_other_servers(raw));
    if shows_its_owner || proof == Proof::WhereShared && !in_shared_directory(path) {
        return Ok(());
    }
    foreign(ForeignReason::Unproven)
}

/// Whether `path` is `.macrod/<file>` or `.macrod/profiles/<file>`.
fn in_shared_directory(path: &Path) -> bool {
    path.ancestors().skip(1).take(2).any(|folder| {
        folder
            .file_name()
            .is_some_and(|name| name == SHARED_DIRECTORY)
    })
}

fn names_rox(text: &str) -> bool {
    lazy_regex::regex_is_match!(
        r"(?i)https?://(?:[a-z0-9-]+\.)*rox\.one(?:[^a-z0-9.-]|$)",
        text
    )
}

fn names_other_servers(text: &str) -> bool {
    lazy_regex::regex_is_match!(
        r"(?i)(?:https?|wss?)://(?:[a-z0-9-]+\.)*macro\.com(?:[^a-z0-9.-]|$)",
        text
    )
}
