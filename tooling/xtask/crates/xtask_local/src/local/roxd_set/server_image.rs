//! The one image all servers of a set run from.

use std::collections::BTreeSet;
use std::path::{Path, PathBuf};
use std::process::Command;

use anyhow::{Context, Result, ensure};

use super::output;
use crate::local::{build::BinariesDir, repo_root, stage::Stage, workspace_root};

#[cfg(test)]
mod test;

const DOCKERFILE: &str = "docker/roxd-server.Dockerfile";
const NIX_STORE: &str = "/nix/store/";
/// Creates the search indexes; the same source the hosted cluster has.
const SEARCH_HELPERS: &str = "infra/stacks/opensearch/helpers";

/// The packages of the Nix store that hold the libraries `ldd` names in its
/// answer. A library can be a link into another package, so `resolve` follows
/// it, and both packages are needed.
fn store_packages(
    answer: &str,
    resolve: impl Fn(&Path) -> Result<PathBuf>,
) -> Result<BTreeSet<PathBuf>> {
    let mut packages = BTreeSet::new();
    for library in answer.split_whitespace().map(Path::new) {
        if !library.starts_with(NIX_STORE) {
            continue;
        }
        for path in [library.to_owned(), resolve(library)?] {
            let inside = path.strip_prefix(NIX_STORE).ok();
            if let Some(package) = inside.and_then(|inside| inside.components().next()) {
                packages.insert(Path::new(NIX_STORE).join(package));
            }
        }
    }
    Ok(packages)
}

fn copy(from: &Path, to: &Path) -> Result<()> {
    let output = Command::new("cp")
        .arg("-a")
        .args([from, to])
        .output()
        .context("running cp")?;
    ensure!(
        output.status.success(),
        "copying {}: {}",
        from.display(),
        String::from_utf8_lossy(&output.stderr)
    );
    Ok(())
}

/// Build the image `name` from `runtime` with `programs` in it.
pub fn build(
    stage: &Stage,
    binaries: &BinariesDir,
    programs: &BTreeSet<String>,
    runtime: &str,
    name: &str,
) -> Result<()> {
    let context = tempfile::tempdir().context("making a directory for the server image")?;
    let context = context.path();
    let part = |name: &str| -> Result<PathBuf> {
        let path = context.join(name);
        std::fs::create_dir_all(&path)?;
        Ok(path)
    };
    let (out, store, prepare) = (part("out")?, part("nix/store")?, part("prepare")?);

    stage.run_step("Copying the server programs", || {
        let mut packages = BTreeSet::new();
        for program in programs {
            let source = binaries.host_dir().join(program);
            // Without the names of functions a program is a third of its size.
            let stripped = Command::new("strip")
                .arg("-o")
                .args([&out.join(program), &source])
                .output()
                .context("running strip")?;
            ensure!(
                stripped.status.success(),
                "{}: {}",
                source.display(),
                String::from_utf8_lossy(&stripped.stderr)
            );
            let libraries = Command::new("ldd").arg(&source).output()?;
            let answer = String::from_utf8_lossy(&libraries.stdout);
            packages.extend(store_packages(&answer, |library| {
                std::fs::canonicalize(library)
                    .with_context(|| format!("following {}", library.display()))
            })?);
        }
        packages
            .iter()
            .try_for_each(|package| copy(package, &store))
    })?;

    stage.run_step("Copying what prepares the data", || {
        copy(&repo_root().join("extensions"), &context.join("extensions"))?;
        let migrations = workspace_root().join("crates/rox_db/rox_db_client/migrations");
        copy(&migrations, &prepare.join("migrations"))?;
        let found = Command::new("sh")
            .args(["-c", "command -v sqlx"])
            .output()?;
        ensure!(found.status.success(), "`sqlx` is not installed");
        let sqlx = String::from_utf8(found.stdout)?;
        copy(Path::new(sqlx.trim()), &prepare.join("sqlx"))
    })?;
    let helpers = repo_root().join(SEARCH_HELPERS);
    let mut install = Command::new("bun");
    install
        .current_dir(&helpers)
        .args(["install", "--frozen-lockfile"]);
    stage.run("Installing the search helpers' packages", &mut install)?;
    let mut bundle = Command::new("bun");
    bundle
        .current_dir(&helpers)
        .args(["build", "scripts/create_indices.ts", "--target=node"])
        .arg(format!(
            "--outfile={}",
            prepare.join("create_indices.mjs").display()
        ));
    stage.run("Bundling the search setup", &mut bundle)?;

    let mut build = Command::new("docker");
    build
        .args(["build", "--quiet"])
        // The default compression takes minutes for programs of this size.
        .arg(format!("--output=type=image,name={name},compression=zstd"))
        .arg("--build-arg")
        .arg(format!("RUNTIME={runtime}"))
        .arg("--file")
        .arg(repo_root().join(DOCKERFILE))
        .arg(context);
    output(stage, "Building the server image", &mut build).map(drop)
}
