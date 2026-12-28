//! Docker Compose as the program that runs the services.
//!
//! Works with anything that provides the `docker compose` command. Only the
//! installation's own Compose project is ever named, so other containers on
//! the computer are neither read nor stopped.

use std::{
    collections::BTreeMap,
    ffi::OsString,
    hash::{DefaultHasher, Hash as _, Hasher as _},
    path::{Path, PathBuf},
    process::{Output, Stdio},
    time::Duration,
};

use local_services_core::{
    bundle::{Bundle, GatewaySettings},
    catalog::ServiceId,
    gateway,
    ports::ServiceRuntime,
    status::{Probe, Probes},
};
use serde::Deserialize;
use serde_json::{Value, json};
use tokio::process::Command;

use crate::{
    files::{FileError, Files, Readers, create_directory, read, write},
    install::assigned,
};

#[cfg(test)]
mod test;

pub(crate) const DOCKER: &str = "docker";
/// How long the program may take to describe its containers.
const PROBE_LIMIT: Duration = Duration::from_secs(10);
/// How long services started together may take to answer, in seconds.
const START_LIMIT: &str = "180";
/// How much of the program's own message goes into an error.
const MESSAGE_LINES: usize = 6;
/// The gateway's Compose file, beside its Caddyfile.
const GATEWAY_FILE: &str = "compose.json";
/// The gateway's configuration.
const CADDYFILE: &str = "Caddyfile";
/// Where the container finds it.
const CADDYFILE_MOUNT: &str = "/etc/rox";
/// Gives the queues service back what it forgets, on each of its starts.
const QUEUES_SCRIPT: &str = include_str!("queues.py");
/// The script's name beside the gateway's configuration.
const QUEUES_FILE: &str = "queues.py";
/// Asks the search indexer to read what already exists.
const SEARCH_FILL_SCRIPT: &str = include_str!("search_fill.sh");
/// What it reads. Chat messages have no such request.
const SEARCH_FILL_KINDS: [&str; 7] = [
    "projects",
    "documents",
    "chats",
    "agent-sessions",
    "emails",
    "calendar-events",
    "calls",
];
/// Healthy only once the script is through: a service that starts earlier finds
/// no queues and asks for them without a pause.
const QUEUES_CHECK: &str =
    "curl -fsS http://localhost:4566/_localstack/init/ready | grep -q SUCCESSFUL";
/// The gateway's own network: the ones of a set may lead nowhere, and a port
/// is not published from such a network alone.
const GATEWAY_NETWORK: &str = "rox-gateway";
/// How the name of a value begins that the person added.
const OWN_VALUE: &str = "ROXD_OWN_";
/// Where the gateway keeps its certificate authority.
const GATEWAY_VOLUME: &str = "rox-gateway-data";

/// Docker Compose did not do what it was asked.
#[derive(Debug, thiserror::Error)]
pub enum ComposeError {
    /// The command could not be started.
    #[error("the `docker` command cannot be started")]
    Command(#[source] std::io::Error),
    /// The command ended with an error.
    #[error("`docker compose {action}` failed: {message}")]
    Refused {
        /// What was asked.
        action: &'static str,
        /// The end of the command's own message.
        message: String,
    },
    /// The command answered with something else than expected.
    #[error("the list of containers cannot be read")]
    Answer(#[source] serde_json::Error),
    /// The gateway's Compose file could not be written.
    #[error("the gateway's configuration cannot be written")]
    Gateway(#[source] FileError),
}

/// An installation run by Docker Compose.
#[derive(Debug, Clone)]
pub struct Compose {
    files: Files,
}

/// One line of `docker compose ps --format json`.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "PascalCase")]
struct Container {
    service: String,
    state: String,
    #[serde(default)]
    health: String,
    #[serde(default)]
    exit_code: i64,
}

impl Container {
    fn probe(&self) -> Probe {
        match (self.state.as_str(), self.health.as_str()) {
            ("running", "healthy") => Probe::Healthy,
            ("running", "unhealthy") => Probe::Unhealthy,
            ("running", "starting") => Probe::Starting,
            // Between its creation and its start; a start that failed, for
            // example on a port in use, leaves its code here.
            ("created", _) if self.exit_code == 0 => Probe::Starting,
            ("running", _) => Probe::Running,
            ("restarting", _) => Probe::Restarting,
            // A paused container holds its port and answers nothing.
            ("paused", _) => Probe::Unhealthy,
            _ => Probe::Exited(self.exit_code),
        }
    }
}

fn containers(answer: &str) -> Result<BTreeMap<String, Probe>, ComposeError> {
    answer
        .lines()
        .filter(|line| !line.trim().is_empty())
        .map(|line| {
            let container: Container = serde_json::from_str(line).map_err(ComposeError::Answer)?;
            let probe = container.probe();
            Ok((container.service, probe))
        })
        .collect()
}

/// The end of what the command said, where the cause is.
pub(crate) fn message(output: &Output) -> String {
    let text = String::from_utf8_lossy(&output.stderr);
    let lines: Vec<&str> = text
        .lines()
        .filter(|line| !line.trim().is_empty())
        .collect();
    let start = lines.len().saturating_sub(MESSAGE_LINES);
    lines.get(start..).unwrap_or_default().join("\n")
}

pub(crate) async fn run(arguments: Vec<OsString>) -> Result<Output, std::io::Error> {
    Command::new(DOCKER)
        .args(arguments)
        .stdin(Stdio::null())
        .kill_on_drop(true)
        .output()
        .await
}

/// The gateway, and what the services get only here, as a Compose file. JSON is
/// valid YAML. `connected` opens the way to the person's own connections.
fn gateway_file(bundle: &Bundle, files: &Files, caddyfile: &str, connected: bool) -> Value {
    let settings: &GatewaySettings = &bundle.gateway;
    // Compose replaces a container when its description changes, and does not
    // see a change inside a mounted file.
    let mut hasher = DefaultHasher::new();
    caddyfile.hash(&mut hasher);
    let configuration = format!("{:x}", hasher.finish());
    let mount = |source: &Path, target: &str| json!({ "type": "bind", "source": source, "target": target, "read_only": true });
    let mut volumes = vec![
        json!({ "type": "volume", "source": GATEWAY_VOLUME, "target": "/data" }),
        mount(&files.status_directory(), "/srv/status"),
        mount(&files.gateway_directory(), CADDYFILE_MOUNT),
    ];
    let optional = [
        (&settings.app_directory, "/srv/app"),
        (&settings.routes_directory, "/etc/caddy/routes"),
    ];
    for (directory, target) in optional {
        if let Some(directory) = directory {
            volumes.push(mount(&files.bundle_directory().join(directory), target));
        }
    }
    if let Some(flags) = &bundle.flags {
        let flags = files.bundle_directory().join(flags);
        volumes.push(mount(&flags, gateway::FLAGS_MOUNT));
    }
    let mut services = json!({
        gateway::CONTAINER: {
            "image": settings.image,
            // Never fetched under this name from a public registry.
            "pull_policy": if bundle.images.is_empty() { "missing" } else { "never" },
            "restart": "unless-stopped",
            // This computer only: nothing is published to the network.
            "ports": [
                format!("127.0.0.1:{}:443", settings.https_port),
                format!("127.0.0.1:{}:80", settings.http_port),
            ],
            "networks": [settings.network, GATEWAY_NETWORK],
            "command": ["caddy", "run", "--config", format!("{CADDYFILE_MOUNT}/{CADDYFILE}")],
            "labels": { "one.rox.gateway.configuration": configuration },
            "volumes": volumes,
            "read_only": true,
            "tmpfs": ["/config"],
            "cap_drop": ["ALL"],
            "cap_add": ["NET_BIND_SERVICE"],
            "security_opt": ["no-new-privileges:true"],
            "healthcheck": {
                "test": ["CMD", "wget", "-q", "-O", "/dev/null", "http://127.0.0.1/healthz"],
                "interval": "10s", "timeout": "3s", "retries": 3,
                "start_period": "20s", "start_interval": "1s",
            },
        },
    });
    for service in ServiceId::all().map(ServiceId::service) {
        if service.environment.is_empty() {
            continue;
        }
        let values: BTreeMap<_, _> = service.environment.iter().copied().collect();
        for name in service.containers {
            services[*name] = json!({ "environment": values });
        }
    }
    for name in ServiceId::Queues.service().containers {
        let script = files.gateway_directory().join(QUEUES_FILE);
        let resources = files.bundle_directory().join(&bundle.resources);
        services[*name]["volumes"] = json!([
            mount(&script, "/etc/localstack/init/ready.d/rox.py"),
            mount(&resources, "/etc/rox/resources.json"),
        ]);
        services[*name]["healthcheck"] = json!({ "test": ["CMD-SHELL", QUEUES_CHECK] });
    }
    for connections in bundle.connections.iter().filter(|_| connected) {
        for name in &connections.containers {
            services[name]["networks"] = json!([connections.network]);
        }
    }
    json!({
        "services": services,
        "volumes": { GATEWAY_VOLUME: {} },
        "networks": { GATEWAY_NETWORK: {} },
    })
}

impl Compose {
    /// The installation with these files.
    #[must_use]
    pub const fn new(files: Files) -> Self {
        Self { files }
    }

    /// Remove the installation's containers, networks and images. The data
    /// stays.
    #[tracing::instrument(name = "local_services.remove", skip_all, err)]
    pub async fn remove(&self, bundle: &Bundle) -> Result<(), ComposeError> {
        self.clear(bundle).await?;
        self.remove_images(&bundle.images).await
    }

    /// Remove the installation's containers and networks, also those of a set
    /// that `bundle` replaces: Compose would go on using an earlier network as
    /// it is, open ones included. The data stays.
    #[tracing::instrument(name = "local_services.clear", skip_all, err)]
    pub async fn clear(&self, bundle: &Bundle) -> Result<(), ComposeError> {
        self.write_gateway(bundle)?;
        self.command(bundle, "down", &["down", "--remove-orphans"])
            .await
    }

    /// Free the space of `images`. One that something else uses stays.
    pub async fn remove_images(&self, images: &[String]) -> Result<(), ComposeError> {
        for image in images {
            let output = run(["image", "rm", image].map(OsString::from).to_vec())
                .await
                .map_err(ComposeError::Command)?;
            if !output.status.success() {
                tracing::warn!(image, "the image stays: {}", message(&output));
            }
        }
        Ok(())
    }

    fn gateway_path(&self) -> PathBuf {
        self.files.gateway_directory().join(GATEWAY_FILE)
    }

    fn write_gateway(&self, bundle: &Bundle) -> Result<(), ComposeError> {
        let caddyfile = gateway::caddyfile();
        let own = read(self.files.secrets_file()).map_err(ComposeError::Gateway)?;
        let connected = assigned(&own.unwrap_or_default())
            .iter()
            .any(|name| name.starts_with(OWN_VALUE));
        let compose = gateway_file(bundle, &self.files, &caddyfile, connected).to_string();
        let path = self.files.gateway_directory().join(CADDYFILE);
        let script = self.files.gateway_directory().join(QUEUES_FILE);
        // The gateway mounts it. Created here, or Docker makes it as root.
        create_directory(self.files.status_directory())
            .and_then(|()| write(path, &caddyfile, Readers::Everyone))
            .and_then(|()| write(script, QUEUES_SCRIPT, Readers::Everyone))
            .and_then(|()| write(self.gateway_path(), &compose, Readers::Owner))
            .map_err(ComposeError::Gateway)
    }

    /// `docker compose` with the installation's files, then `action`.
    fn arguments(&self, bundle: &Bundle, action: &[&str]) -> Vec<OsString> {
        let set = self.files.bundle_directory();
        let inside = |path: &PathBuf| set.join(path).into_os_string();
        let mut arguments: Vec<OsString> =
            vec!["compose".into(), "-p".into(), (&bundle.project).into()];
        let directory = bundle.project_directory.clone().unwrap_or_default();
        arguments.extend(["--project-directory".into(), inside(&directory)]);
        for file in &bundle.compose_files {
            arguments.extend(["-f".into(), inside(file)]);
        }
        arguments.extend(["-f".into(), self.gateway_path().into_os_string()]);
        for file in &bundle.env_files {
            arguments.extend(["--env-file".into(), inside(file)]);
        }
        if !bundle.secrets.is_empty() {
            let secrets = self.files.secrets_file();
            arguments.extend(["--env-file".into(), secrets.into_os_string()]);
        }
        arguments.extend(action.iter().map(OsString::from));
        arguments
    }

    async fn compose(
        &self,
        bundle: &Bundle,
        action: &'static str,
        options: &[&str],
        services: &[ServiceId],
    ) -> Result<(), ComposeError> {
        if services.is_empty() {
            return Ok(());
        }
        self.write_gateway(bundle)?;
        let mut words = vec![action];
        words.extend(options);
        words.extend(
            services
                .iter()
                .flat_map(|service| service.service().containers),
        );
        self.command(bundle, action, &words).await
    }

    /// Run one `docker compose` command to its end.
    async fn command(
        &self,
        bundle: &Bundle,
        action: &'static str,
        words: &[&str],
    ) -> Result<(), ComposeError> {
        let output = run(self.arguments(bundle, words))
            .await
            .map_err(ComposeError::Command)?;
        if output.status.success() {
            return Ok(());
        }
        Err(ComposeError::Refused {
            action,
            message: message(&output),
        })
    }
}

impl ServiceRuntime for Compose {
    type Err = ComposeError;

    #[tracing::instrument(name = "local_services.probe", skip_all, err)]
    async fn probe(&self, bundle: &Bundle) -> Result<Probes, ComposeError> {
        let arguments = [
            "compose",
            "-p",
            &bundle.project,
            "ps",
            "-a",
            "--format",
            "json",
        ];
        let answer = run(arguments.map(OsString::from).to_vec());
        // No answer, no command and no engine all mean the same to a person:
        // the state of the services is not known.
        match tokio::time::timeout(PROBE_LIMIT, answer).await {
            Ok(Ok(output)) if output.status.success() => {
                containers(&String::from_utf8_lossy(&output.stdout)).map(Some)
            }
            Ok(Ok(output)) => {
                tracing::warn!(status = ?output.status, "docker compose ps failed");
                Ok(None)
            }
            Ok(Err(error)) => {
                tracing::warn!(?error, "docker cannot be started");
                Ok(None)
            }
            Err(_) => {
                tracing::warn!("docker compose ps did not answer in time");
                Ok(None)
            }
        }
    }

    #[tracing::instrument(name = "local_services.start", skip_all, fields(services = ?services), err)]
    async fn start(&self, bundle: &Bundle, services: &[ServiceId]) -> Result<(), ComposeError> {
        // Without `--no-deps` Compose would also start services of modules
        // the person did not choose.
        let options = ["-d", "--no-deps", "--wait", "--wait-timeout", START_LIMIT];
        self.compose(bundle, "up", &options, services).await
    }

    #[tracing::instrument(name = "local_services.prepare", skip_all, fields(service = %service), err)]
    async fn prepare(&self, bundle: &Bundle, service: ServiceId) -> Result<(), ComposeError> {
        for job in bundle.prepare.get(&service).into_iter().flatten() {
            let words = ["run", "--rm", "--no-deps", "-T", job];
            self.command(bundle, "run", &words).await?;
        }
        Ok(())
    }

    #[tracing::instrument(name = "local_services.fill_search", skip_all, err)]
    async fn fill_search(&self, bundle: &Bundle) -> Result<(), ComposeError> {
        let mut words = vec!["exec", "-T"];
        words.extend(ServiceId::SearchIndexer.service().containers);
        words.extend(["sh", "-c", SEARCH_FILL_SCRIPT, "search_fill.sh"]);
        words.extend(SEARCH_FILL_KINDS);
        self.command(bundle, "exec", &words).await
    }

    #[tracing::instrument(name = "local_services.stop", skip_all, fields(services = ?services), err)]
    async fn stop(&self, bundle: &Bundle, services: &[ServiceId]) -> Result<(), ComposeError> {
        self.compose(bundle, "stop", &[], services).await
    }
}
