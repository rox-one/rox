//! `Stand check` — every backend service, built from the commit under test,
//! started on one GitHub machine with made-up data and tested through its real
//! gateway and sign-in (`just local-e2e-rust`). A manual browser-smoke option
//! adds the authenticated document and channel UI tests on that same stand.
//! Generated into `stand_check.yml`.
//!
//! It runs code from pull requests of a public repository, so it reads no
//! secret, asks only to read the repository and keeps no credential in the
//! checkout. The stack's login server returns sign-in codes and its keys are
//! public: nothing here may open it to a network.
//!
//! The build has no cache and holds one of the organisation's machines for its
//! whole length. So only a change to the stack itself or to its tests starts
//! it; any other branch starts it by hand. `CI gate` does not wait for it.

use gh_workflow::expr::typed::{Bool, Expr, always, cancelled, failure, github, input};
use gh_workflow::{
    Concurrency, Event, Job, Level, Permissions, PullRequest, Run, Step, Workflow,
    WorkflowDispatch, WorkflowInput,
};
use xtask_paths::RepoGlob;

use crate::workflows::actions::LocalSetupReqsWeb;
use crate::workflows::{
    code_check_cloud_storage, github_hosted, runners,
    steps::{self, FluentBuilder},
    vars,
};

#[cfg(test)]
mod test;

/// The stack instance the job starts: its own Compose project and ports.
const INSTANCE: &str = "stand-check";

/// An explicit manual request; ordinary pull requests remain Rust-only.
const BROWSER_SMOKE: &str = "browser_smoke";

/// Where the stack's logs are written when a test fails.
const STACK_LOGS: xtask_paths::RuntimePath<'static> =
    xtask_paths::runtime_path!("target/stand-check");

/// A build without a cache, the start and the tests, with room to spare: no run
/// has been timed yet.
const JOB_MINUTES: u32 = 150;

/// Files whose change in a pull request starts a run.
const PATHS: &[RepoGlob<'static>] = &[
    xtask_paths::repo_glob!("crates/testing/local_e2e/**"),
    xtask_paths::repo_glob!("crates/testing/local_e2e_test_support/**"),
    xtask_paths::repo_glob!("docker/**"),
    xtask_paths::repo_glob!("tooling/seed_cli/**"),
    xtask_paths::repo_glob!("tooling/xtask/crates/xtask_local/**"),
    xtask_paths::repo_glob!(".github/workflows/stand_check.yml"),
];

/// Build the workflow.
pub fn stand_check() -> Workflow {
    let pull_request = PATHS.iter().fold(PullRequest::default(), |event, path| {
        event.add_path(path.as_str())
    });
    Workflow::new("Stand check")
        .permissions(Permissions {
            contents: Some(Level::Read),
            ..Default::default()
        })
        .on(Event::default()
            .pull_request(pull_request)
            .workflow_dispatch(
                WorkflowDispatch::default().add_input(
                    BROWSER_SMOKE,
                    WorkflowInput::boolean()
                        .description(
                            "Also run authenticated Chromium document and channel smoke tests",
                        )
                        .default(false),
                ),
            ))
        // A newer push makes the run of the older one worthless.
        .concurrency(
            Concurrency::new(format!("stand-check-{}", github().git_ref()))
                .cancel_in_progress(true),
        )
        .map(vars::with_global_env)
        .add_job("stand", stand())
}

/// Chromium and its dependencies are installed only for the manual smoke.
fn browser_smoke_requested() -> Expr<Bool> {
    github()
        .event_name()
        .eq("workflow_dispatch")
        .and(input::<Bool>(BROWSER_SMOKE).eq(true))
}

fn install_browser() -> Step<Run> {
    Step::new("Install Chromium for browser smoke")
        .run("env -u LD_LIBRARY_PATH bunx playwright install --with-deps chromium")
        .working_directory(xtask_paths::repo_dir!("apps/web"))
        .timeout_minutes(10u32)
        .if_condition(browser_smoke_requested())
}

/// Build the services, start the stack, run its tests and remove it.
fn stand() -> Job {
    Job::default()
        .name("Servers on a temporary stand")
        .timeout_minutes(JOB_MINUTES)
        .runs_on(runners::GITHUB_LINUX)
        .map(code_check_cloud_storage::with_test_compile_env)
        // Warnings are for the Rust checks: this job answers whether the servers
        // work, and unused code in the launcher must not keep them from starting.
        .add_env(("RUSTFLAGS", "-C link-arg=-fuse-ld=mold"))
        .add_env(("SQLX_OFFLINE", "true"))
        // The two largest services do not link beside each other in the 16 GB of
        // GitHub's machine when four crates compile at once.
        .add_env(("CARGO_BUILD_JOBS", "2"))
        .add_env(("LOCAL_E2E_INSTANCE", INSTANCE))
        // No test starts an agent, and the agents' image takes minutes to build.
        .add_env(("DEV_DANGEROUS_LOCAL_CONTAINERS", "false"))
        .add_step(steps::checkout(false, false))
        .add_step(github_hosted::free_disk_space())
        .add_step(allow_sandbox())
        .add_step(steps::setup_nix())
        .add_step(LocalSetupReqsWeb::new("Setup").shell(github_hosted::CI_SHELL))
        .add_step(install_browser())
        .add_step(
            Step::new("Build, start and test the stand")
                .run(include_str!("scripts/stand_check.sh"))
                .add_env((
                    "STAND_BROWSER_SMOKE",
                    browser_smoke_requested().then_else("true", "false"),
                ))
                .shell("bash"),
        )
        .add_step(stack_logs())
        .add_step(
            steps::upload_artifact_action("stand-check-logs", STACK_LOGS)
                .if_no_files_found("ignore")
                .retention_days(7)
                .step()
                .if_condition(failure().or(cancelled())),
        )
        .add_step(remove())
}

/// The stack runs people's code inside bubblewrap, which GitHub's machines keep
/// from creating user namespaces (docs/development/running-locally.md).
fn allow_sandbox() -> Step<Run> {
    Step::new("Let the stack use bubblewrap")
        .run("sudo sysctl -w kernel.apparmor_restrict_unprivileged_userns=0")
}

/// What every container of the stack logged, and how its start went.
fn stack_logs() -> Step<Run> {
    Step::new("Collect the stand's logs")
        .run(format!(
            "mkdir -p {logs}\n\
             docker compose -p macro-{INSTANCE} logs --no-color > {logs}/containers.log 2>&1 || true\n\
             cp infra/local/generated/{INSTANCE}/run/*.log {logs}/ 2>/dev/null || true",
            logs = STACK_LOGS.as_str(),
        ))
        .if_condition(failure().or(cancelled()))
}

/// GitHub discards the machine anyway. Removing the stand checks the command
/// people use where nobody discards it.
fn remove() -> Step<Run> {
    Step::new("Remove the stand")
        .run(format!(
            "just stack down --instance {INSTANCE}\n\
             left=$(docker ps -aq --filter name=macro-{INSTANCE}- | wc -l)\n\
             volumes=$(docker volume ls -q --filter name={INSTANCE} | wc -l)\n\
             networks=$(docker network ls -q --filter name={INSTANCE} | wc -l)\n\
             echo \"Left after removal: $left containers, $volumes volumes, $networks networks\" | tee -a \"$GITHUB_STEP_SUMMARY\"\n\
             [ \"$left$volumes$networks\" = 000 ]",
        ))
        .if_condition(always())
}
