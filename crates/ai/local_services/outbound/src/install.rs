//! Putting a set of services on the computer.
//!
//! Everything here is inside the RoxD directory and Docker. The hosts file,
//! certificates, the network and other programs are never touched.

use std::{
    collections::{BTreeMap, BTreeSet},
    ffi::OsString,
    fs::File,
    io::{ErrorKind, Read as _},
    net::{Ipv4Addr, TcpListener},
    path::{Component, Path, PathBuf},
};

use local_services_core::{
    bundle::{self, Bundle, BundleError},
    secrets::Missing,
};
use sha2::{Digest as _, Sha256};

use crate::{
    compose::{message, run},
    files::{FileError, Files, Readers, create_directory, read, write},
    keys::{self, KeyError},
};

#[cfg(test)]
mod test;

/// The first Docker Compose that writes `configs` from a Compose file itself.
const COMPOSE_AT_LEAST: (u32, u32) = (2, 24);
/// The first line of the file with secrets.
const SECRETS_NOTE: &str = "\
# Made on this computer by `roxd local install`. The data of the local services
# cannot be opened without these values: copy this file together with the data,
# and do not change what is here.
#
# Your own keys, for example for models, may be added as ROXD_OWN_<NAME>=value.
# Until there is one, only link previews reach the internet from here.
# ROXD_OWN_CONNECTIONS=on opens the way without a key, for example for webhooks.
";

/// Why a set was not installed.
#[derive(Debug, thiserror::Error)]
pub enum InstallError {
    /// The directory has no manifest.
    #[error("{0} holds no set of services: it has no {name}", name = bundle::FILE_NAME)]
    NoSet(PathBuf),
    /// The manifest is not valid.
    #[error(transparent)]
    Bundle(#[from] BundleError),
    /// A file of the set is missing, damaged or not listed.
    #[error("the set of services is damaged: {0}; download it again")]
    Damaged(String),
    /// Another set was installed under the same version.
    #[error("version {0} is already installed with other contents")]
    OtherContents(String),
    /// A file could not be used.
    #[error(transparent)]
    File(#[from] FileError),
    /// The program that runs the containers is absent.
    #[error("the `docker` command cannot be started; install a program that runs Linux containers")]
    NoDocker(#[source] std::io::Error),
    /// It is there and refuses.
    #[error("Docker does not answer: {0}")]
    Silent(String),
    /// It is too old.
    #[error(
        "Docker Compose {found} is too old; {major}.{minor} or later is needed",
        major = COMPOSE_AT_LEAST.0, minor = COMPOSE_AT_LEAST.1
    )]
    OldCompose {
        /// The version it names.
        found: String,
    },
    /// It runs another kind of containers.
    #[error("Docker runs {0} containers; the services need Linux ones")]
    OtherContainers(String),
    /// Not enough memory for the chosen modules.
    #[error("Docker has {has_mib} MiB of memory and the chosen modules take about {needs_mib} MiB")]
    Memory {
        /// What Docker may use.
        has_mib: u64,
        /// What the services take.
        needs_mib: u32,
    },
    /// Another program answers at the gateway's port.
    #[error("port {0} of this computer is taken by another program")]
    PortTaken(u16),
    /// There is data, and what opens it is gone.
    #[error(
        "this computer has data of the local services but not {0}, without which it cannot be opened: put that file back from a copy"
    )]
    SecretsLost(PathBuf),
    /// A secret could not be made.
    #[error("the installation's own secrets cannot be made")]
    Key(#[from] KeyError),
    /// Some images are neither on the computer nor in the set.
    #[error("the set lacks these images: {0}")]
    NoImages(String),
}

/// A set of services found on the disk, not installed yet.
#[derive(Debug)]
pub struct FoundSet {
    directory: PathBuf,
    manifest: String,
    /// What the manifest says.
    pub bundle: Bundle,
}

/// Puts sets of services into a RoxD directory.
#[derive(Debug, Clone)]
pub struct Installer {
    files: Files,
}

async fn docker(arguments: &[&str]) -> Result<Result<String, String>, InstallError> {
    let arguments: Vec<OsString> = arguments.iter().map(OsString::from).collect();
    let output = run(arguments).await.map_err(InstallError::NoDocker)?;
    Ok(if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).trim().to_owned())
    } else {
        Err(message(&output))
    })
}

async fn answer(arguments: &[&str]) -> Result<String, InstallError> {
    docker(arguments).await?.map_err(InstallError::Silent)
}

/// Major and minor of a version like `v2.40.1-desktop.1`.
fn major_minor(version: &str) -> Option<(u32, u32)> {
    let mut parts = version.trim_start_matches('v').split('.');
    let mut number = || parts.next()?.parse().ok();
    Some((number()?, number()?))
}

/// A path of the manifest that stays inside the set.
fn inside(path: &str) -> Option<PathBuf> {
    let path = Path::new(path);
    let plain = |part| matches!(part, Component::Normal(_));
    (path.components().next().is_some() && path.components().all(plain)).then(|| path.to_owned())
}

fn file_error(path: &Path) -> impl FnOnce(std::io::Error) -> FileError {
    let path = path.to_owned();
    |source| FileError { path, source }
}

fn checksum(path: &Path) -> Result<String, FileError> {
    let sum = || -> std::io::Result<String> {
        let mut file = File::open(path)?;
        let mut hasher = Sha256::new();
        // An archive of images has gigabytes.
        let mut piece = vec![0; 1 << 20];
        loop {
            let read = file.read(&mut piece)?;
            let Some(read) = piece.get(..read).filter(|read| !read.is_empty()) else {
                return Ok(format!("{:x}", hasher.finalize()));
            };
            hasher.update(read);
        }
    };
    sum().map_err(file_error(path))
}

impl FoundSet {
    /// Read the set in `directory` and check every file of it.
    pub fn open(directory: &Path) -> Result<Self, InstallError> {
        let manifest = read(directory.join(bundle::FILE_NAME))?
            .ok_or_else(|| InstallError::NoSet(directory.to_owned()))?;
        let found = Self {
            directory: directory.to_owned(),
            bundle: Bundle::parse(&manifest)?,
            manifest,
        };
        for (name, wanted) in &found.bundle.files {
            let path = inside(name).ok_or_else(|| {
                InstallError::Damaged(format!("{name} is outside of the set's directory"))
            })?;
            let path = directory.join(path);
            if !path.is_file() {
                return Err(InstallError::Damaged(format!("{name} is missing")));
            }
            if checksum(&path)? != *wanted {
                return Err(InstallError::Damaged(format!("{name} has changed")));
            }
        }
        for name in found.named_files() {
            let listed = name
                .to_str()
                .is_some_and(|name| found.bundle.files.contains_key(name));
            if !listed {
                let name = name.display();
                return Err(InstallError::Damaged(format!("{name} is not listed")));
            }
        }
        Ok(found)
    }

    /// The files the manifest points at.
    fn named_files(&self) -> impl Iterator<Item = &PathBuf> {
        let bundle = &self.bundle;
        let lists = bundle.compose_files.iter().chain(&bundle.env_files);
        let ones = [&bundle.flags, &bundle.image_archive];
        lists
            .chain([&bundle.resources])
            .chain(ones.into_iter().flatten())
    }

    /// Copy the set to `target`. The images stay where they are: they are
    /// loaded into Docker and would only take the space twice.
    fn copy_to(&self, target: &Path) -> Result<(), FileError> {
        let archive = self.bundle.image_archive.as_deref();
        for name in self.bundle.files.keys() {
            let path = Path::new(name);
            if Some(path) == archive {
                continue;
            }
            let to = target.join(path);
            if let Some(parent) = to.parent() {
                create_directory(parent.to_owned())?;
            }
            std::fs::copy(self.directory.join(path), &to).map_err(file_error(&to))?;
        }
        write(
            target.join(bundle::FILE_NAME),
            &self.manifest,
            Readers::Owner,
        )
    }
}

/// Whether the gateway could listen on `port`. A port that only an
/// administrator may open is Docker's to open, not this program's.
fn port_is_free(port: u16) -> bool {
    match TcpListener::bind((Ipv4Addr::LOCALHOST, port)) {
        Ok(_) => true,
        Err(error) => error.kind() != ErrorKind::AddrInUse,
    }
}

/// `NAME="value"` as Docker Compose reads it back.
fn assignment(name: &str, value: &str) -> String {
    let value = value.trim_end().replace('\n', "\\n");
    format!("{name}=\"{value}\"\n")
}

/// The names a file of assignments gives a value to.
pub(crate) fn assigned(text: &str) -> BTreeSet<String> {
    text.lines()
        .filter(|line| !line.starts_with('#'))
        .filter_map(|line| line.split_once('='))
        .filter(|(_, value)| !value.trim_matches('"').is_empty())
        .map(|(name, _)| name.trim().to_owned())
        .collect()
}

/// `text` with the values in `made` instead of any older ones.
fn with_values(text: &str, made: &BTreeMap<String, String>) -> String {
    let mut kept: String = text
        .lines()
        .filter(|line| {
            let name = line.split_once('=').map(|(name, _)| name.trim());
            name.is_none_or(|name| !made.contains_key(name))
        })
        .flat_map(|line| [line, "\n"])
        .collect();
    kept.extend(made.iter().map(|(name, value)| assignment(name, value)));
    kept
}

impl Installer {
    /// Installs into the RoxD directory of `files`.
    #[must_use]
    pub const fn new(files: Files) -> Self {
        Self { files }
    }

    /// Look whether this computer can run the set. Changes nothing.
    pub async fn check_computer(&self, set: &FoundSet, needs_mib: u32) -> Result<(), InstallError> {
        let compose = answer(&["compose", "version", "--short"]).await?;
        if major_minor(&compose).is_none_or(|found| found < COMPOSE_AT_LEAST) {
            return Err(InstallError::OldCompose { found: compose });
        }
        let kind = answer(&["info", "--format", "{{.OSType}}"]).await?;
        if kind != "linux" {
            return Err(InstallError::OtherContainers(kind));
        }
        let memory = answer(&["info", "--format", "{{.MemTotal}}"]).await?;
        let has_mib = memory.parse::<u64>().unwrap_or_default() >> 20;
        if has_mib < u64::from(needs_mib) {
            return Err(InstallError::Memory { has_mib, needs_mib });
        }
        let gateway = &set.bundle.gateway;
        if self.gateway_ports().await? != [gateway.http_port, gateway.https_port] {
            for port in [gateway.http_port, gateway.https_port] {
                if !port_is_free(port) {
                    return Err(InstallError::PortTaken(port));
                }
            }
        }
        if read(self.files.secrets_file())?.is_none() && self.has_data(&set.bundle).await? {
            return Err(InstallError::SecretsLost(self.files.secrets_file()));
        }
        Ok(())
    }

    /// The ports of the set that is installed now, when its gateway runs.
    async fn gateway_ports(&self) -> Result<Vec<u16>, InstallError> {
        let Some(text) = read(self.files.bundle_directory().join(bundle::FILE_NAME))? else {
            return Ok(Vec::new());
        };
        let installed = Bundle::parse(&text)?;
        let label = format!("label=com.docker.compose.project={}", installed.project);
        let service = format!(
            "label=com.docker.compose.service={}",
            local_services_core::gateway::CONTAINER
        );
        let running = answer(&["ps", "-q", "--filter", &label, "--filter", &service]).await?;
        Ok(if running.is_empty() {
            Vec::new()
        } else {
            vec![installed.gateway.http_port, installed.gateway.https_port]
        })
    }

    async fn has_data(&self, bundle: &Bundle) -> Result<bool, InstallError> {
        let label = format!("label=com.docker.compose.project={}", bundle.project);
        let volumes = answer(&["volume", "ls", "-q", "--filter", &label]).await?;
        Ok(!volumes.is_empty())
    }

    /// Give Docker the images it lacks, from the set alone: nothing is fetched
    /// under the set's own names from a public registry.
    pub async fn load_images(&self, set: &FoundSet) -> Result<(), InstallError> {
        let missing = self.missing_images(&set.bundle).await?;
        if missing.is_empty() {
            return Ok(());
        }
        let Some(archive) = &set.bundle.image_archive else {
            return Err(InstallError::NoImages(missing.join(", ")));
        };
        let archive = set.directory.join(archive);
        answer(&["load", "-q", "-i", &archive.to_string_lossy()]).await?;
        let missing = self.missing_images(&set.bundle).await?;
        if missing.is_empty() {
            Ok(())
        } else {
            Err(InstallError::NoImages(missing.join(", ")))
        }
    }

    async fn missing_images(&self, bundle: &Bundle) -> Result<Vec<String>, InstallError> {
        let mut missing = Vec::new();
        for image in &bundle.images {
            if docker(&["image", "inspect", "-f", "{{.Id}}", image])
                .await?
                .is_err()
            {
                missing.push(image.clone());
            }
        }
        Ok(missing)
    }

    /// Make the secrets the set needs and the installation does not have. One
    /// that exists is never replaced: the data was written with it.
    pub fn make_secrets(&self, set: &FoundSet) -> Result<(), InstallError> {
        let path = self.files.secrets_file();
        let text = read(path.clone())?;
        let existing = text.as_deref().map(assigned).unwrap_or_default();
        let missing: Missing = set.bundle.secrets.missing(&existing);
        if missing.is_empty() {
            return Ok(());
        }
        let made = keys::make(&missing)?;
        let text = with_values(text.as_deref().unwrap_or(SECRETS_NOTE), &made);
        Ok(write(path, &text, Readers::Owner)?)
    }

    /// Copy the set beside the others and make it the installed one. Until the
    /// last step the earlier set stays in place whole.
    pub fn place(&self, set: &FoundSet) -> Result<(), InstallError> {
        let version = &set.bundle.version;
        let (relative, full) = self.files.version_directory(version);
        match read(full.join(bundle::FILE_NAME))? {
            Some(manifest) if manifest == set.manifest => {}
            Some(_) => return Err(InstallError::OtherContents(version.clone())),
            None => {
                let parent = full.parent().unwrap_or(&full).to_owned();
                create_directory(parent.clone())?;
                let pending = tempfile::tempdir_in(&parent).map_err(file_error(&parent))?;
                set.copy_to(pending.path())?;
                open_to_containers(pending.path())?;
                std::fs::rename(pending.path(), &full).map_err(file_error(&full))?;
            }
        }
        Ok(self.point_at(&relative)?)
    }

    fn point_at(&self, target: &Path) -> Result<(), FileError> {
        let link = self.files.bundle_link();
        let parent = link.parent().unwrap_or(&link).to_owned();
        let pending = tempfile::tempdir_in(&parent).map_err(file_error(&parent))?;
        let new = pending.path().join("link");
        link_directory(target, &new).map_err(file_error(&new))?;
        std::fs::rename(&new, &link).map_err(file_error(&link))
    }

    /// Forget the installed set. Its containers, images and data are Docker's.
    pub fn forget(&self) -> Result<(), InstallError> {
        let link = self.files.bundle_link();
        match std::fs::remove_file(&link) {
            Err(error) if error.kind() != ErrorKind::NotFound => {
                return Err(FileError::from_io(&link, error).into());
            }
            _ => {}
        }
        self.remove_sets_except(None)
    }

    /// Remove the copies of sets that `version` replaced: each holds the whole
    /// app. The directory a set was installed from is the person's and stays.
    pub fn remove_sets_except(&self, version: Option<&str>) -> Result<(), InstallError> {
        let sets = self.files.versions_directory();
        let entries = match std::fs::read_dir(&sets) {
            Err(error) if error.kind() == ErrorKind::NotFound => return Ok(()),
            entries => entries.map_err(file_error(&sets))?,
        };
        for entry in entries {
            let entry = entry.map_err(file_error(&sets))?;
            if version.is_none_or(|version| entry.file_name() != version) {
                let path = entry.path();
                std::fs::remove_dir_all(&path).map_err(file_error(&path))?;
            }
        }
        Ok(())
    }
}

impl FileError {
    fn from_io(path: &Path, source: std::io::Error) -> Self {
        file_error(path)(source)
    }
}

#[cfg(unix)]
fn link_directory(target: &Path, link: &Path) -> std::io::Result<()> {
    std::os::unix::fs::symlink(target, link)
}

#[cfg(windows)]
fn link_directory(target: &Path, link: &Path) -> std::io::Result<()> {
    std::os::windows::fs::symlink_dir(target, link)
}

/// A temporary directory is closed to others, and the containers that read
/// from it run as their own users. A set is the same for everyone and holds no
/// secret.
#[cfg(unix)]
fn open_to_containers(directory: &Path) -> Result<(), FileError> {
    use std::os::unix::fs::PermissionsExt as _;
    let permissions = std::fs::Permissions::from_mode(0o755);
    std::fs::set_permissions(directory, permissions).map_err(file_error(directory))
}

#[cfg(not(unix))]
fn open_to_containers(_: &Path) -> Result<(), FileError> {
    Ok(())
}
