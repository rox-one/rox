//! Which config a macrod serves. One machine runs one runtime per config: the
//! default `~/.roxd/roxd.toml`, and named profiles at
//! `~/.roxd/profiles/<name>.toml` (`--profile <name>`). `--config <path>`
//! names any other file.
//!
//! Settings from before RoxD had this folder arrive through
//! [`crate::carry_over`].

use std::fmt;
use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};
use std::str::FromStr;

use harness_id::HarnessId;

use crate::config::{self, Config, HarnessCredentials};

#[cfg(test)]
mod test;

/// The default config's file name in `~/.roxd`.
const CONFIG_FILE: &str = "roxd.toml";
/// Where named profiles live inside `~/.roxd`.
const PROFILES_DIRECTORY: &str = "profiles";
const PROFILE_EXTENSION: &str = "toml";
/// The profile name used when a folder or host name has no usable characters.
const UNNAMED_PROFILE: &str = "roxd";

/// A profile's name: lowercase letters, digits, `-`, and `_`.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct ProfileName(String);

/// A string that is not a valid [`ProfileName`].
#[derive(Debug, thiserror::Error)]
#[error("`{0}` is not a profile name: use lowercase letters, digits, `-`, and `_`")]
pub struct InvalidProfileName(String);

impl FromStr for ProfileName {
    type Err = InvalidProfileName;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        if lazy_regex::regex_is_match!(r"^[a-z0-9_-]+$", value) {
            Ok(Self(value.to_owned()))
        } else {
            Err(InvalidProfileName(value.to_owned()))
        }
    }
}

impl fmt::Display for ProfileName {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        formatter.write_str(&self.0)
    }
}

impl ProfileName {
    /// Underlying validated profile identifier.
    pub fn as_str(&self) -> &str {
        &self.0
    }

    /// The profile name closest to free text such as a folder or host name:
    /// lowercased, with each run of other characters turned into one `-`.
    fn from_label(label: &str) -> Self {
        let mut name = String::new();
        for character in label.chars().flat_map(char::to_lowercase) {
            let allowed = character.is_ascii_lowercase()
                || character.is_ascii_digit()
                || character == '_'
                || character == '-';
            if allowed {
                name.push(character);
            } else if !name.ends_with('-') {
                name.push('-');
            }
        }
        name.trim_matches('-')
            .parse()
            .unwrap_or_else(|_| Self(UNNAMED_PROFILE.to_owned()))
    }

    /// `name` for 1, `name-<number>` after that.
    fn numbered(&self, number: u32) -> Self {
        if number <= 1 {
            self.clone()
        } else {
            Self(format!("{}-{number}", self.0))
        }
    }
}

/// `~/.roxd`: the default config and the profiles beside it.
#[derive(Debug, Clone)]
pub struct MacrodHome {
    directory: PathBuf,
}

impl MacrodHome {
    /// This user's `~/.roxd`.
    pub fn locate() -> rootcause::Result<Self> {
        config::macrod_directory()
            .map(|directory| Self { directory })
            .ok_or_else(|| {
                rootcause::report!(
                    "no home directory: pass --config or set HOME (USERPROFILE on Windows)"
                )
            })
    }

    /// The directory at `directory`, laid out like `~/.roxd`.
    pub fn at(directory: &Path) -> Self {
        Self {
            directory: directory.to_owned(),
        }
    }

    /// Root `~/.roxd` directory path.
    pub fn directory(&self) -> &Path {
        &self.directory
    }

    /// `~/.roxd/roxd.toml`.
    pub fn default_config(&self) -> PathBuf {
        self.directory.join(CONFIG_FILE)
    }

    fn profiles_directory(&self) -> PathBuf {
        self.directory.join(PROFILES_DIRECTORY)
    }

    /// `~/.roxd/profiles/<name>.toml`.
    pub fn profile_config(&self, name: &ProfileName) -> PathBuf {
        self.profiles_directory()
            .join(format!("{name}.{PROFILE_EXTENSION}"))
    }

    /// `base` numbered from `first_number` up, the first with no config yet.
    fn first_unused_profile(&self, base: &ProfileName, first_number: u32) -> ProfileName {
        let mut number = first_number;
        loop {
            let name = base.numbered(number);
            if !self.profile_config(&name).exists() {
                return name;
            }
            number += 1;
        }
    }

    /// Every named profile, sorted. Files whose name is not a profile name
    /// cannot be selected with `--profile`, so they are left out.
    pub fn profiles(&self) -> std::io::Result<Vec<ProfileName>> {
        let entries = match std::fs::read_dir(self.profiles_directory()) {
            Ok(entries) => entries,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
            Err(error) => return Err(error),
        };
        let mut names = Vec::new();
        for entry in entries {
            let path = entry?.path();
            if path.extension().and_then(|extension| extension.to_str()) != Some(PROFILE_EXTENSION)
            {
                continue;
            }
            let name = path
                .file_stem()
                .and_then(|stem| stem.to_str())
                .and_then(|stem| stem.parse().ok());
            if let Some(name) = name {
                names.push(name);
            }
        }
        names.sort();
        Ok(names)
    }

    /// The profile name offered for a second runtime on this machine:
    /// `<host>-2`, or the next number not taken yet.
    pub fn suggested_profile(&self, machine_name: &str) -> ProfileName {
        self.first_unused_profile(&ProfileName::from_label(machine_name), 2)
    }
}

/// The config one macrod serves, and the profile it is, if any.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ConfigSelection {
    /// The config file.
    pub path: PathBuf,
    /// The named profile `path` belongs to; `None` for the default config
    /// and `--config` paths.
    pub profile: Option<ProfileName>,
}

impl ConfigSelection {
    /// The config `--config` or `--profile` names, else the default one.
    pub fn resolve(
        config: Option<PathBuf>,
        profile: Option<ProfileName>,
    ) -> rootcause::Result<Self> {
        match (config, profile) {
            (Some(_), Some(_)) => rootcause::bail!("pass --config or --profile, not both"),
            (Some(path), None) => Ok(Self {
                path,
                profile: None,
            }),
            (None, Some(profile)) => Ok(Self::profile_in(&MacrodHome::locate()?, profile)),
            (None, None) => Ok(Self::default_in(&MacrodHome::locate()?)),
        }
    }

    /// `~/.roxd/roxd.toml`.
    pub fn default_in(home: &MacrodHome) -> Self {
        Self {
            path: home.default_config(),
            profile: None,
        }
    }

    /// `~/.roxd/profiles/<profile>.toml`.
    pub fn profile_in(home: &MacrodHome, profile: ProfileName) -> Self {
        Self {
            path: home.profile_config(&profile),
            profile: Some(profile),
        }
    }

    /// The name a pairing requests: the machine's name, and the profile's
    /// after it. The default config keeps just the machine's name.
    pub fn pairing_name(&self, machine_name: &str) -> String {
        match &self.profile {
            Some(profile) => format!("{machine_name} · {profile}"),
            None => machine_name.to_owned(),
        }
    }
}

/// Ask on the terminal for the profile a second runtime on this machine
/// should use, after `served` turned out to be taken. An empty answer takes
/// `suggestion`; `None` when input ends.
pub fn ask_for_profile(
    served: &Path,
    suggestion: &ProfileName,
    input: &mut impl BufRead,
    output: &mut impl Write,
) -> std::io::Result<Option<ProfileName>> {
    writeln!(
        output,
        "Another roxd is already running with {}.",
        served.display()
    )?;
    writeln!(
        output,
        "Start another machine on this computer under a new profile (Ctrl-C to cancel)."
    )?;
    loop {
        write!(output, "Profile name [{suggestion}]: ")?;
        output.flush()?;
        let mut answer = String::new();
        if input.read_line(&mut answer)? == 0 {
            return Ok(None);
        }
        let answer = answer.trim();
        if answer.is_empty() {
            return Ok(Some(suggestion.clone()));
        }
        match answer.parse() {
            Ok(name) => return Ok(Some(name)),
            Err(error) => writeln!(output, "{error}")?,
        }
    }
}

/// One config `roxd profiles` lists.
#[derive(Debug, PartialEq, Eq)]
pub struct ListedConfig {
    /// `None` for the default config.
    pub profile: Option<ProfileName>,
    /// The config file.
    pub path: PathBuf,
    /// What the file says about pairing.
    pub pairing: Pairing,
    /// Whether a macrod holds it right now.
    pub serving: Serving,
}

/// A listed config's pairing.
#[derive(Debug, PartialEq, Eq)]
pub enum Pairing {
    /// No file yet (only the default config is listed without one).
    NoConfig,
    /// The file has no valid credential.
    NotPaired,
    /// Paired to this harness.
    Paired(HarnessId),
    /// The file does not load; `macrod` on it shows why.
    Invalid,
    /// The file is another program's.
    Foreign,
}

/// Whether a macrod is serving a listed config.
#[derive(Debug, PartialEq, Eq)]
pub enum Serving {
    /// A macrod holds its lock.
    Running,
    /// Nothing holds it.
    Stopped,
    /// The lock could not be probed.
    Unknown,
}

/// The default config and every profile, in that order.
pub fn list(home: &MacrodHome) -> std::io::Result<Vec<ListedConfig>> {
    let default = std::iter::once((None, home.default_config()));
    let profiles = home.profiles()?.into_iter().map(|profile| {
        let path = home.profile_config(&profile);
        (Some(profile), path)
    });
    Ok(default
        .chain(profiles)
        .map(|(profile, path)| {
            let pairing = pairing_of(&path);
            ListedConfig {
                serving: match config::is_served(&path) {
                    // Whoever serves another program's file is not a roxd.
                    _ if pairing == Pairing::Foreign => Serving::Stopped,
                    Ok(true) => Serving::Running,
                    Ok(false) => Serving::Stopped,
                    Err(_) => Serving::Unknown,
                },
                pairing,
                profile,
                path,
            }
        })
        .collect())
}

fn pairing_of(path: &Path) -> Pairing {
    if !path.exists() {
        return Pairing::NoConfig;
    }
    match Config::load(path) {
        Ok(config) => config
            .credentials
            .filter(HarnessCredentials::is_valid)
            .map_or(Pairing::NotPaired, |credentials| {
                Pairing::Paired(credentials.harness_id)
            }),
        Err(config::ConfigError::Foreign(_)) => Pairing::Foreign,
        Err(_) => Pairing::Invalid,
    }
}

/// `roxd profiles` output: one aligned row per config, under a header.
pub fn render(configs: &[ListedConfig]) -> String {
    let rows: Vec<[String; 4]> = configs
        .iter()
        .map(|listed| {
            [
                listed
                    .profile
                    .as_ref()
                    .map_or_else(|| "(default)".to_owned(), ProfileName::to_string),
                match listed.serving {
                    Serving::Running => "running",
                    Serving::Stopped => "stopped",
                    Serving::Unknown => "unknown",
                }
                .to_owned(),
                match &listed.pairing {
                    Pairing::NoConfig => "no config".to_owned(),
                    Pairing::NotPaired => "not paired".to_owned(),
                    Pairing::Paired(harness_id) => harness_id.to_string(),
                    Pairing::Invalid => "invalid config".to_owned(),
                    Pairing::Foreign => "not a Rox config".to_owned(),
                },
                listed.path.display().to_string(),
            ]
        })
        .collect();
    let header = [
        "PROFILE".to_owned(),
        "MACROD".to_owned(),
        "HARNESS".to_owned(),
        "CONFIG".to_owned(),
    ];
    let mut widths = [0; 4];
    for row in std::iter::once(&header).chain(&rows) {
        for (width, cell) in widths.iter_mut().zip(row) {
            *width = (*width).max(cell.chars().count());
        }
    }
    let mut table = String::new();
    for row in std::iter::once(&header).chain(&rows) {
        let line = row
            .iter()
            .zip(widths)
            .map(|(cell, width)| format!("{cell:<width$}"))
            .collect::<Vec<_>>()
            .join("  ");
        table.push_str(line.trim_end());
        table.push('\n');
    }
    table
}
