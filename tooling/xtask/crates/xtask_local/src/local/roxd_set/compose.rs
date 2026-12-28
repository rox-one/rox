//! The local stack's merged Compose file, made independent of the checkout.
//!
//! A set runs where there is no repository: nothing is built, no directory of
//! the computer is mounted, no port is published, and the few mounted files
//! are written into the Compose file itself.

use std::collections::{BTreeMap, BTreeSet};
use std::path::Path;

use anyhow::{Context, Result, bail};
use serde_json::{Map, Value, json};

use super::values::Values;

#[cfg(test)]
mod test;

/// Where the sign-in service finds its first setup.
const KICKSTART_DIRECTORY: &str = "/usr/local/fusionauth/kickstart";
const KICKSTART_FILE: &str = "/usr/local/fusionauth/kickstart/kickstart.json";

/// Mounts that only a checkout has: what they held is in the images. The last
/// one is Docker itself, which no service of a set may command.
const LEFT_OUT: &[&str] = &[
    "/app",
    "/app/extensions",
    "/app/out",
    "/app/src",
    "/nix/store",
    "/var/run/docker.sock",
];

/// Settings of a service that a set keeps as they are.
const KEPT: &[&str] = &[
    "command",
    "entrypoint",
    "expose",
    "healthcheck",
    "init",
    "logging",
    "networks",
    "profiles",
    "restart",
    "ulimits",
    "working_dir",
];

/// Settings a set has no use for. RoxD starts services in order itself.
const REMOVED: &[&str] = &["build", "depends_on", "extra_hosts", "ports"];

/// The network that leads outside. All others are closed, so that a program of
/// the set cannot report, download or send anything unasked.
pub const OUTSIDE: &str = "outside";
/// Containers whose whole work is to fetch the pages of links.
const FETCHERS: &[&str] = &["image_proxy_service", "unfurl_service"];

/// The set's Compose file, as far as it is known before the images are named.
pub struct Shape {
    services: Map<String, Value>,
    configs: Map<String, Value>,
    volumes: BTreeSet<String>,
    networks: BTreeSet<String>,
}

/// A name for a file in the Compose file.
fn config_name(target: &str) -> String {
    target
        .trim_start_matches('/')
        .replace(|c: char| !c.is_ascii_alphanumeric(), "-")
}

impl Shape {
    /// Take `containers` from the merged Compose file `config`.
    pub fn new(
        config: &Value,
        containers: &BTreeSet<&str>,
        values: &mut Values,
        sign_in_setup: &str,
    ) -> Result<Self> {
        let mut shape = Self {
            services: Map::new(),
            configs: Map::new(),
            volumes: BTreeSet::new(),
            networks: BTreeSet::new(),
        };
        for &name in containers {
            let service = config["services"][name]
                .as_object()
                .with_context(|| format!("the local stack has no container {name}"))?;
            shape
                .take(name, service, values, sign_in_setup)
                .with_context(|| format!("container {name}"))?;
        }
        Ok(shape)
    }

    fn take(
        &mut self,
        name: &str,
        service: &Map<String, Value>,
        values: &mut Values,
        sign_in_setup: &str,
    ) -> Result<()> {
        // Nobody may put another image under this name on a public registry.
        let mut taken = Map::from_iter([("pull_policy".to_owned(), json!("never"))]);
        for (key, value) in service.iter().filter(|(_, value)| !value.is_null()) {
            match key.as_str() {
                "image" => {}
                "environment" => {
                    let environment = environment(name, value, values)?;
                    taken.insert(key.clone(), environment);
                }
                "volumes" => self.mounts(&mut taken, value, sign_in_setup)?,
                key if KEPT.contains(&key) => {
                    taken.insert(key.to_owned(), value.clone());
                }
                key if REMOVED.contains(&key) => {}
                key => bail!("decide what a set does with `{key}`"),
            }
        }
        let networks = service.get("networks").and_then(Value::as_object);
        self.networks
            .extend(networks.into_iter().flat_map(Map::keys).cloned());
        if FETCHERS.contains(&name) {
            taken
                .entry("networks")
                .or_insert_with(|| json!({}))
                .as_object_mut()
                .with_context(|| format!("the networks of {name}"))?
                .insert(OUTSIDE.to_owned(), Value::Null);
        }
        self.services.insert(name.to_owned(), taken.into());
        Ok(())
    }

    fn mounts(
        &mut self,
        taken: &mut Map<String, Value>,
        mounts: &Value,
        sign_in_setup: &str,
    ) -> Result<()> {
        let mut volumes = Vec::new();
        let mut configs = Vec::new();
        for mount in mounts.as_array().into_iter().flatten() {
            let part = |key: &str| mount[key].as_str().unwrap_or_default();
            let (source, target) = (part("source"), part("target"));
            if part("type") == "volume" {
                self.volumes.insert(source.to_owned());
                volumes.push(json!({ "type": "volume", "source": source, "target": target }));
                continue;
            }
            if LEFT_OUT.contains(&target) {
                continue;
            }
            let (target, content) = if target == KICKSTART_DIRECTORY {
                (KICKSTART_FILE, sign_in_setup.to_owned())
            } else {
                let source = Path::new(source);
                if !source.is_file() {
                    bail!("decide what a set has instead of the mount at {target}");
                }
                let content = std::fs::read_to_string(source)
                    .with_context(|| format!("reading {}", source.display()))?;
                (target, content.replace('$', "$$"))
            };
            let config = config_name(target);
            self.configs
                .insert(config.clone(), json!({ "content": content }));
            configs.push(json!({ "source": config, "target": target, "mode": 0o444 }));
        }
        if !volumes.is_empty() {
            taken.insert("volumes".to_owned(), volumes.into());
        }
        if !configs.is_empty() {
            taken.insert("configs".to_owned(), configs.into());
        }
        Ok(())
    }

    /// The finished Compose file, with the image of each container. JSON is
    /// valid YAML.
    pub fn finish(mut self, images: &BTreeMap<String, String>) -> Result<Value> {
        for (name, service) in &mut self.services {
            let image = images
                .get(name)
                .with_context(|| format!("container {name} has no image"))?;
            service["image"] = json!(image);
        }
        // Compose names them after the installation's project.
        let named = |names: BTreeSet<String>, settings: Value| -> Map<String, Value> {
            let named = names.into_iter().map(|name| (name, settings.clone()));
            named.collect()
        };
        let mut networks = named(self.networks, json!({ "internal": true }));
        networks.insert(OUTSIDE.to_owned(), json!({}));
        Ok(json!({
            "services": self.services,
            "configs": self.configs,
            "volumes": named(self.volumes, json!({})),
            "networks": networks,
        }))
    }
}

fn environment(container: &str, environment: &Value, values: &mut Values) -> Result<Value> {
    let mut taken = BTreeMap::new();
    for (name, value) in environment.as_object().into_iter().flatten() {
        let Some(value) = value.as_str() else {
            continue;
        };
        if let Some(value) = values.of(container, name, value)? {
            taken.insert(name, value);
        }
    }
    Ok(json!(taken))
}
