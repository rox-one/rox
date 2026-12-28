//! `cargo x local-bundle`: builds the set of services that `roxd local install`
//! puts on a person's computer.
//!
//! The source is the local stack itself, so a set cannot drift from what is
//! developed and tested: its Compose files are merged with the additions in
//! `infra/local/roxd/compose.yml`, made independent of the checkout
//! ([`compose`]), and stripped of every key this repository publishes
//! ([`values`]). Nothing is uploaded or published.

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};
use std::process::Command;

use anyhow::{Context, Result, bail, ensure};
use clap::Args;
use local_services_core::{
    bundle::{self, Bundle},
    catalog::ServiceId,
    gateway,
};
use serde_json::{Value, json};
use sha2::{Digest as _, Sha256};

use super::build::{BinariesDir, runtime_image_tag};
use super::computers::{Computers, Fleet};
use super::env_layer::write_dotenv;
use super::gen_compose::{self, Sidecars};
use super::instance::{Instance, Port};
use super::local_env::{LocalEnv, Tunnels};
use super::{Mode, arch, fusionauth, repo_root, resources, stage::Stage};

mod compose;
mod server_image;
mod values;

/// The instance whose settings the set starts from. Nothing runs as it.
const INSTANCE: &str = "local-bundle";
/// What a set adds to the local stack.
const OVERLAY: &str = "infra/local/roxd/compose.yml";
/// The file storage's addresses, for the gateway.
const STORAGE_ROUTES: &str = "infra/self-hosted/storage-routes.caddy";
/// The Compose project of every installation.
const PROJECT: &str = "rox-local";
/// The gateway's image.
const GATEWAY_IMAGE: &str = "caddy:2-alpine";
/// Compose services that prepare a service once it has started.
const PREPARE: [(ServiceId, &str); 3] = [
    (ServiceId::Database, "prepare_database"),
    (ServiceId::Events, "prepare_events"),
    (ServiceId::SearchIndex, "prepare_search"),
];
/// Containers that call other companies for the person: models, mail, calendars,
/// sign-in with another account. They reach the internet once the person adds
/// a connection; until then they have only stand-ins for the keys, and a task's
/// text or a question would go out for nothing.
const CONNECTED: &[&str] = &[
    "agent_harness_service",
    "ai_editing_worker",
    "authentication-service",
    "calendar_service",
    "document_storage_service",
    "email_pubsub_workers",
    "email_service",
];
/// The parts of the set.
const COMPOSE_FILE: &str = "compose.json";
const RESOURCES_FILE: &str = "resources.json";
const FLAGS_FILE: &str = "flags.json";
const ROUTES_DIRECTORY: &str = "routes";
const APP_DIRECTORY: &str = "app";
const ARCHIVE_FILE: &str = "images.tar";

#[derive(Args)]
pub struct LocalBundleArgs {
    /// The set's version: a directory name on the person's computer.
    #[arg(long)]
    version: String,
    /// The built server programs. For people, build them without the features
    /// of the local stack, as docs/guides/production-rox-one.md section 8 says.
    #[arg(long)]
    binaries: PathBuf,
    /// A new directory for the set.
    #[arg(long)]
    output: PathBuf,
    /// The image of a container that is built in the repository, when it is not
    /// here under the name the local stack gives it.
    #[arg(long = "image", value_name = "CONTAINER=IMAGE", value_parser = container_image)]
    images: Vec<(String, String)>,
    /// The built web app.
    #[arg(long)]
    app: Option<PathBuf>,
    /// Put the images into the set. Without it they have to be in Docker.
    #[arg(long)]
    archive: bool,
    /// Port of the plain address on the computer.
    #[arg(long, default_value_t = 80)]
    http_port: u16,
    /// Port of the encrypted address on the computer.
    #[arg(long, default_value_t = 443)]
    https_port: u16,
}

fn container_image(text: &str) -> Result<(String, String), String> {
    text.split_once('=')
        .filter(|(container, image)| !container.is_empty() && !image.is_empty())
        .map(|(container, image)| (container.to_owned(), image.to_owned()))
        .ok_or_else(|| "expected CONTAINER=IMAGE".to_owned())
}

/// The address the app is opened at without a change to the computer.
fn origin(http_port: u16) -> String {
    match http_port {
        80 => format!("http://{}", gateway::PLAIN_DOMAIN),
        port => format!("http://{}:{port}", gateway::PLAIN_DOMAIN),
    }
}

/// Every container of the catalog that the Compose file describes, and the
/// jobs that prepare them. The gateway is described by `roxd`.
fn containers() -> BTreeSet<&'static str> {
    ServiceId::all()
        .flat_map(|id| id.service().containers.iter().copied())
        .filter(|name| *name != gateway::CONTAINER)
        .chain(PREPARE.map(|(_, job)| job))
        .collect()
}

/// The features of this version, each as a local stack has it.
fn flags() -> Result<Value> {
    let path = repo_root().join("feature-flags.json");
    let declared: BTreeMap<String, Value> = serde_json::from_str(
        &std::fs::read_to_string(&path).with_context(|| format!("reading {}", path.display()))?,
    )?;
    let flags = declared
        .into_iter()
        .map(|(key, flag)| {
            let local = flag["local"].clone();
            ensure!(local.is_boolean(), "the flag {key} has no `local` value");
            Ok((key, local))
        })
        .collect::<Result<BTreeMap<_, _>>>()?;
    Ok(json!({ "flags": flags }))
}

/// The local stack as one Compose file, and its published values by name.
struct LocalStack {
    config: Value,
    published: BTreeMap<String, String>,
    sign_in_setup: Value,
    runtime_image: String,
    /// The addresses it is opened at.
    origins: Vec<String>,
}

impl LocalStack {
    fn new(stage: &Stage, binaries: &BinariesDir) -> Result<Self> {
        let instance = Instance::derive(Some(INSTANCE), None)?;
        let directory = instance.ensure_artifact_dir()?;
        let computers = Computers::new(Mode::Local, Fleet::Off, &instance);
        // From the code alone: a developer's Doppler, shell and emulators have
        // no place in a set.
        let local = LocalEnv::for_instance(Mode::Local, &instance, true, Tunnels::default())?;
        let mut env = local.boot_stub_env();
        env.extend(local.to_env());
        computers.write_env(&mut env)?;
        for name in values::ADDED {
            env.entry((*name).to_owned())
                .or_insert_with(|| values::NOT_SET.to_owned());
        }
        let env_file = directory.join("local.generated.env");
        write_dotenv(&env_file, &env)?;

        fusionauth::write_kickstart(&instance, None, None, None)?;
        let kickstart = gen_compose::kickstart_dir(&instance).join("kickstart.json");
        let sign_in_setup = serde_json::from_str(&std::fs::read_to_string(kickstart)?)?;
        gen_compose::generate(
            Mode::Local,
            &instance,
            binaries,
            // The gateway of a set serves the app, not the local proxy.
            false,
            Sidecars::default(),
            &computers,
        )?;

        let mut files = gen_compose::compose_files(&instance);
        files.push(repo_root().join(OVERLAY));
        let runtime_image = runtime_image_tag(arch::detect()?)?;
        let mut command = gen_compose::docker_compose(&instance, &files, &env_file);
        command.env("ROXD_RUNTIME_IMAGE", &runtime_image).args([
            "--profile",
            "prepare",
            "config",
            "--format",
            "json",
        ]);
        let config = output(stage, "Merging the local stack's description", &mut command)?;
        let port = instance.port(Port::Proxy);
        Ok(Self {
            config: serde_json::from_str(&config).context("reading the merged Compose file")?,
            published: env,
            sign_in_setup,
            runtime_image,
            origins: vec![
                super::frontend::https_origin(&instance)?,
                format!("https://localhost:{port}"),
            ],
        })
    }

    /// The image each container runs now, or the one given for it.
    fn images(&self, given: &[(String, String)]) -> Result<BTreeMap<String, String>> {
        let given: BTreeMap<_, _> = given.iter().cloned().collect();
        let containers = containers();
        for name in given.keys() {
            ensure!(
                containers.contains(name.as_str()),
                "a set has no container {name}"
            );
        }
        containers
            .into_iter()
            .map(|name| {
                let service = &self.config["services"][name];
                let image = given
                    .get(name)
                    .cloned()
                    .or_else(|| service["image"].as_str().map(str::to_owned));
                let Some(image) = image else {
                    let recipe = service["build"]["dockerfile"].as_str().unwrap_or("?");
                    bail!("build {recipe} and pass --image {name}=<its image>");
                };
                Ok((name.to_owned(), image))
            })
            .collect()
    }

    /// The server programs the containers run.
    fn programs(&self) -> BTreeSet<String> {
        containers()
            .into_iter()
            .filter_map(|name| self.config["services"][name]["command"][0].as_str())
            .filter_map(|command| command.strip_prefix("/app/out/"))
            .map(str::to_owned)
            .collect()
    }
}

/// The answer of a command, or its own message when it fails.
fn output(stage: &Stage, label: &str, command: &mut Command) -> Result<String> {
    let mut text = String::new();
    stage.run_step(label, || {
        let output = command.output().with_context(|| format!("{command:?}"))?;
        ensure!(
            output.status.success(),
            "{command:?}: {}",
            String::from_utf8_lossy(&output.stderr)
        );
        text = String::from_utf8(output.stdout)?;
        Ok(())
    })?;
    Ok(text)
}

fn docker(arguments: &[&str]) -> Command {
    let mut command = Command::new("docker");
    command.args(arguments);
    command
}

/// The set's own name for the images of `containers`: one for each different
/// image, called after the first container that runs it.
fn own_names(images: &BTreeMap<String, String>, version: &str) -> BTreeMap<String, String> {
    let mut names = BTreeMap::new();
    for (container, image) in images {
        let name = || format!("{PROJECT}/{}:{version}", container.replace('_', "-"));
        names.entry(image.clone()).or_insert_with(name);
    }
    names
}

fn checksums(directory: &Path) -> Result<BTreeMap<String, String>> {
    let mut found = BTreeMap::new();
    let mut waiting = vec![directory.to_owned()];
    while let Some(next) = waiting.pop() {
        for entry in std::fs::read_dir(&next)? {
            let path = entry?.path();
            if path.is_dir() {
                waiting.push(path);
                continue;
            }
            let name: Vec<_> = path
                .strip_prefix(directory)?
                .components()
                .map(|part| part.as_os_str().to_string_lossy())
                .collect();
            let mut hasher = Sha256::new();
            std::io::copy(&mut std::fs::File::open(&path)?, &mut hasher)?;
            found.insert(name.join("/"), format!("{:x}", hasher.finalize()));
        }
    }
    Ok(found)
}

fn write_json(path: &Path, value: &Value) -> Result<()> {
    std::fs::write(path, format!("{value:#}\n"))
        .with_context(|| format!("writing {}", path.display()))
}

/// Build a set into a new directory.
pub fn build(args: &LocalBundleArgs) -> Result<()> {
    let stage = Stage::from_env_cli(false);
    let output_directory = std::path::absolute(&args.output)?;
    ensure!(
        !output_directory.exists(),
        "{} exists: a set goes into a new directory",
        output_directory.display()
    );
    let binaries = BinariesDir::classify(&args.binaries)?;
    let stack = LocalStack::new(&stage, &binaries)?;
    let mut images = stack.images(&args.images)?;

    let origin = origin(args.http_port);
    let mut values = values::Values::new(stack.origins.clone(), origin);
    let setup = values::sign_in_setup(stack.sign_in_setup.clone())?;
    let shape = compose::Shape::new(&stack.config, &containers(), &mut values, &setup)?;

    let server = format!("{PROJECT}/server:{}", args.version);
    server_image::build(
        &stage,
        &binaries,
        &stack.programs(),
        &stack.runtime_image,
        &server,
    )?;
    for image in images.values_mut() {
        if *image == stack.runtime_image {
            image.clone_from(&server);
        }
    }

    // Under the set's own names: `latest` and `alpine` move, and an image that
    // the person removes for another program would take the services with it.
    images.insert("gateway".to_owned(), GATEWAY_IMAGE.to_owned());
    let mut names = own_names(&images, &args.version);
    names.insert(server.clone(), server);
    stage.run_step("Naming the images", || {
        for (image, name) in names.iter().filter(|(image, name)| image != name) {
            let tagged = docker(&["tag", image, name]).output()?;
            ensure!(
                tagged.status.success(),
                "the image {image} is not here: {}",
                String::from_utf8_lossy(&tagged.stderr).trim()
            );
        }
        Ok(())
    })?;
    let gateway_image = names.get(GATEWAY_IMAGE).cloned().unwrap_or_default();
    let named = images
        .into_iter()
        .filter_map(|(container, image)| Some((container, names.get(&image)?.clone())))
        .collect();
    let compose = shape.finish(&named)?;
    let text = format!("{compose:#}\n");
    values::refuse_published(&text, &stack.published)?;

    std::fs::create_dir(&output_directory)
        .with_context(|| format!("creating {}", output_directory.display()))?;
    std::fs::write(output_directory.join(COMPOSE_FILE), text)?;
    write_json(
        &output_directory.join(RESOURCES_FILE),
        &resources::manifest(),
    )?;
    write_json(&output_directory.join(FLAGS_FILE), &flags()?)?;
    let routes = output_directory.join(ROUTES_DIRECTORY);
    std::fs::create_dir(&routes)?;
    std::fs::copy(
        repo_root().join(STORAGE_ROUTES),
        routes.join("storage.caddy"),
    )?;
    if let Some(app) = &args.app {
        let mut copy = Command::new("cp");
        copy.arg("-r")
            .arg(app)
            .arg(output_directory.join(APP_DIRECTORY));
        stage.run("Copying the app", &mut copy)?;
    }
    let image_names: BTreeSet<&String> = names.values().collect();
    if args.archive {
        let mut save = docker(&["save", "-o"]);
        save.arg(output_directory.join(ARCHIVE_FILE))
            .args(&image_names);
        stage.run("Saving the images", &mut save)?;
    }

    let prepare: BTreeMap<_, _> = PREPARE.iter().map(|(id, job)| (id, [job])).collect();
    let manifest = json!({
        "schema": 1,
        "version": args.version,
        "project": PROJECT,
        "composeFiles": [COMPOSE_FILE],
        "resources": RESOURCES_FILE,
        "flags": FLAGS_FILE,
        "gateway": {
            "image": gateway_image,
            "network": "services",
            "httpPort": args.http_port,
            "httpsPort": args.https_port,
            "appDirectory": args.app.as_ref().map(|_| APP_DIRECTORY),
            "routesDirectory": ROUTES_DIRECTORY,
        },
        "connections": { "network": compose::OUTSIDE, "containers": CONNECTED },
        "prepare": prepare,
        "secrets": values.secrets(),
        "images": image_names,
        "imageArchive": args.archive.then_some(ARCHIVE_FILE),
        "files": checksums(&output_directory)?,
        "dataFormats": data_formats(&stack.config),
    });
    // The reader has the last word on whether this is a manifest.
    Bundle::parse(&manifest.to_string())?;
    write_json(&output_directory.join(bundle::FILE_NAME), &manifest)?;
    println!("{}", output_directory.display());
    Ok(())
}

/// The data format of each service that keeps data and rewrites it for a new
/// version: the version of the program that owns the files.
fn data_formats(config: &Value) -> BTreeMap<ServiceId, String> {
    let kept = [
        ServiceId::Database,
        ServiceId::Identity,
        ServiceId::Events,
        ServiceId::SearchIndex,
        ServiceId::Vault,
    ];
    kept.into_iter()
        .filter_map(|id| {
            let first = id.service().containers.first()?;
            let image = config["services"][*first]["image"].as_str()?;
            Some((id, image.to_owned()))
        })
        .collect()
}

#[cfg(test)]
mod test;
