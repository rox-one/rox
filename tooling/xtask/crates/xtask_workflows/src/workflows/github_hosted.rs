//! Runs the pull request checks and `Main Tests` on GitHub-hosted runners.
//!
//! This repository has no Namespace runners, so a job with a Namespace label
//! waits for one until GitHub cancels it. [`github_hosted`] moves a workflow's
//! jobs to the matching GitHub-hosted machines, drops the steps that only work
//! on Namespace and enters the smaller `ci` dev shell. The workflow modules stay
//! as they are upstream.
//!
//! Only `PR CI`, `Main Tests`, the workflows they call and `PR Privacy Check`
//! go through it.
//! Deploys and releases keep their labels: moving them would start them.

use gh_workflow::{Input, Job, JobKind, Run, RunsOn, Step, StepValue, Workflow};

use crate::workflows::runners;

#[cfg(test)]
mod test;

const CACHE_ACTION: &str = "namespacelabs/nscloud-cache-action";

/// Steps that maintain a Namespace cache volume or its remote sccache.
const NAMESPACE_STEPS: &[&str] = &[
    "Reuse the kept cargo target",
    "Seal the kept cargo target",
    "Configure Namespace remote sccache",
];

/// Composite actions that enter a dev shell and take its name as `shell`.
const DEV_SHELL_ACTIONS: &[&str] = &[
    "./.github/actions/setup-nix-dev-shell",
    "./.github/actions/setup-reqs-web",
];

/// The flake's dev shell without the tools no check runs. A hosted job builds
/// its shell from an empty Nix store every time.
pub(crate) const CI_SHELL: &str = "ci";

/// GitHub's machines have fewer cores and start without a warm volume, so a
/// moved job gets this many times its Namespace limit.
const TIMEOUT_FACTOR: u32 = 3;

/// GitHub ends a hosted job after six hours whatever its limit says.
const MAX_TIMEOUT_MINUTES: u32 = 360;

/// Marks the job that compiles and runs the workspace's nextest suite.
const NEXTEST_THREADS: &str = "NEXTEST_TEST_THREADS";

/// vCPUs of GitHub's standard Linux machine on a public repository.
const GITHUB_LINUX_CPUS: &str = "4";

/// How many browsers the functional suite runs at once.
const FUNCTIONAL_TEST_WORKERS: &str = "FUNCTIONAL_TEST_WORKERS";

/// One browser fewer than [`GITHUB_LINUX_CPUS`]. With the 8 meant for
/// Namespace's 16 vCPUs, pages load so slowly that healthy tests time out.
const GITHUB_LINUX_BROWSERS: &str = "3";

/// Move every Namespace job of `workflow` to a GitHub-hosted runner.
pub fn github_hosted(mut workflow: Workflow) -> Workflow {
    for job in workflow.jobs.iter_mut().flat_map(|jobs| jobs.values_mut()) {
        if let JobKind::Run(job) = job {
            move_job(job);
        }
    }
    workflow
}

fn move_job(job: &mut Job) {
    let Some(hosted) = job
        .runs_on
        .as_ref()
        .and_then(|label| label.0.as_str())
        .and_then(hosted_label)
    else {
        return;
    };
    job.runs_on = Some(RunsOn(hosted.into()));
    job.timeout_minutes = job
        .timeout_minutes
        .map(|minutes| (minutes * TIMEOUT_FACTOR).min(MAX_TIMEOUT_MINUTES));
    // One test thread per vCPU, as on Namespace. The job also compiles the whole
    // workspace without a cache, so its limit is the longest GitHub allows.
    if let Some(threads) = job
        .env
        .as_mut()
        .and_then(|env| env.0.get_mut(NEXTEST_THREADS))
    {
        *threads = GITHUB_LINUX_CPUS.into();
        job.timeout_minutes = Some(MAX_TIMEOUT_MINUTES);
    }
    job.steps = job
        .steps
        .take()
        .map(|steps| steps.into_iter().filter_map(hosted_step).collect());
}

/// The GitHub-hosted runner for a Namespace label, or `None` for any other.
fn hosted_label(label: &str) -> Option<&'static str> {
    if label.starts_with("namespace-profile-linux-") {
        Some(runners::GITHUB_LINUX)
    } else if label.starts_with("nscloud-macos-") {
        Some("macos-15")
    } else if label.starts_with("nscloud-windows-") {
        Some("windows-2022")
    } else {
        None
    }
}

/// The step as it runs on a GitHub-hosted machine, or `None` when it only
/// works on Namespace.
fn hosted_step(mut step: StepValue) -> Option<StepValue> {
    if step
        .name
        .as_deref()
        .is_some_and(|name| NAMESPACE_STEPS.contains(&name))
    {
        return None;
    }
    if let Some(workers) = step
        .env
        .as_mut()
        .and_then(|env| env.0.get_mut(FUNCTIONAL_TEST_WORKERS))
    {
        *workers = GITHUB_LINUX_BROWSERS.into();
    }
    let uses = step.uses.as_ref().map(ToString::to_string);
    let uses = uses.as_deref().unwrap_or_default();
    if DEV_SHELL_ACTIONS.contains(&uses) {
        return Some(in_ci_shell(step));
    }
    if !uses.starts_with(CACHE_ACTION) {
        return Some(step);
    }
    // The volume also gave the job its disk space.
    step.if_condition
        .is_none()
        .then(|| free_disk_space().into())
}

/// The dev shell step with [`CI_SHELL`], unless it names a shell of its own.
fn in_ci_shell(mut step: StepValue) -> StepValue {
    let with = step.with.get_or_insert_with(Input::default);
    with.0
        .entry("shell".to_owned())
        .or_insert_with(|| CI_SHELL.into());
    step
}

/// Remove the toolchains in GitHub's Linux image that no check uses. The Nix
/// store and a cargo `target` do not fit beside them.
pub(crate) fn free_disk_space() -> Step<Run> {
    Step::new("Free disk space").run(
        "sudo rm -rf /usr/local/lib/android /usr/share/dotnet /opt/ghc /usr/local/.ghcup /opt/hostedtoolcache/CodeQL\ndf -h /",
    )
}
