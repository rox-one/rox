use gh_workflow::{Job, JobKind, Workflow};

use super::{GITHUB_LINUX_CPUS, github_hosted};
use crate::workflows::steps::setup_dev_shell_named;
use crate::workflows::{WORKFLOWS, cloud_storage_tests, pr_ci, web_app_tests};

/// GitHub queues a job until a runner with its label appears, and this
/// repository has none from Namespace.
#[test]
fn checks_and_main_tests_need_no_namespace_runner() {
    let mut files: Vec<String> = pr_ci::called_files();
    files.extend(
        [
            "pr-ci.yml",
            "pr-privacy-check.yml",
            "main_tests.yml",
            "web-app-tests.yml",
            "cloud_storage_tests.yml",
        ]
        .map(str::to_owned),
    );

    for file in files {
        let workflow = WORKFLOWS
            .iter()
            .find(|workflow| workflow.file_name == file)
            .unwrap_or_else(|| panic!("{file} is not generated"));
        let yaml = (workflow.render_yaml)().expect("workflow renders");
        for needle in ["namespace-profile-", "nscloud-", "nsc cache"] {
            assert!(
                !yaml.contains(needle),
                "{file} contains {needle:?}: render it with render_on_github"
            );
        }
    }
}

/// The workspace compiles cold there, on 4 vCPUs instead of 32.
#[test]
fn the_nextest_job_fits_a_github_hosted_machine() {
    let jobs = github_hosted(cloud_storage_tests::cloud_storage_tests())
        .jobs
        .expect("the workflow has jobs");
    let Some(JobKind::Run(test)) = jobs.get("test") else {
        panic!("test is not a job of its own");
    };

    assert_eq!(test.timeout_minutes, Some(360));
    let env = test.env.as_ref().expect("the job sets its environment");
    assert_eq!(env.0["NEXTEST_TEST_THREADS"], "4");
}

/// Eight browsers on 4 CPUs made healthy tests time out, so the hosted job must
/// start fewer than it has CPUs.
#[test]
fn the_browser_suite_leaves_a_cpu_free() {
    let jobs = github_hosted(web_app_tests::web_app_tests())
        .jobs
        .expect("the workflow has jobs");
    let Some(JobKind::Run(functional)) = jobs.get("functional") else {
        panic!("functional is not a job of its own");
    };
    let workers: u32 = functional
        .steps
        .iter()
        .flatten()
        .find_map(|step| step.env.as_ref()?.0.get("FUNCTIONAL_TEST_WORKERS"))
        .and_then(|value| value.as_str()?.parse().ok())
        .expect("the suite sets its workers");

    let cpus: u32 = GITHUB_LINUX_CPUS.parse().expect("a number");
    assert!(workers < cpus, "{workers} browsers on {cpus} CPUs");
}

/// Every hosted job builds its dev shell from an empty Nix store, so none may
/// enter `default` with its terminal tools.
#[test]
fn hosted_jobs_enter_the_ci_shell() {
    let jobs = github_hosted(web_app_tests::web_app_tests())
        .jobs
        .expect("the workflow has jobs");
    let Some(JobKind::Run(test)) = jobs.get("test") else {
        panic!("test is not a job of its own");
    };

    assert_eq!(shells(test), ["ci"]);
}

/// A job that asks for another shell needs that one's tools.
#[test]
fn a_named_shell_stays() {
    let job = Job::new("desktop")
        .runs_on("namespace-profile-linux-medium")
        .add_step(setup_dev_shell_named("tauri-linux"));
    let jobs = github_hosted(Workflow::new("test").add_job("desktop", job))
        .jobs
        .expect("the workflow has jobs");
    let Some(JobKind::Run(desktop)) = jobs.get("desktop") else {
        panic!("desktop is not a job of its own");
    };

    assert_eq!(shells(desktop), ["tauri-linux"]);
}

/// The dev shell each of `job`'s steps enters, in order.
fn shells(job: &Job) -> Vec<&str> {
    job.steps
        .iter()
        .flatten()
        .filter_map(|step| step.with.as_ref()?.0.get("shell")?.as_str())
        .collect()
}
