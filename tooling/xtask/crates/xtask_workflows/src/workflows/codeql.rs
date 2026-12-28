//! `CodeQL` — GitHub's security analysis of `main`, once a day. Its findings
//! appear under Security, Code scanning. Generated into `codeql.yml`.
//!
//! GitHub's own setup of the same analysis always runs on pull requests and
//! pushes too. It must stay off: while it is on, GitHub refuses the results this
//! workflow uploads.

use gh_workflow::{Event, Job, Level, Permissions, Schedule, Workflow, WorkflowDispatch};

use crate::workflows::actions::{GithubCodeqlActionAnalyze, GithubCodeqlActionInit};
use crate::workflows::{runners, steps};

#[cfg(test)]
mod test;

/// 01:17 UTC: done before the nightly `Main Tests` start at 03:00, and off the
/// full hour, when GitHub starts schedules late.
const DAILY: &str = "17 1 * * *";

/// The slowest language that has finished here took 24 minutes. Rust is the
/// largest and has not finished yet.
const JOB_MINUTES: u32 = 180;

/// A CodeQL language: its job id, its name for CodeQL, and what a reader calls it.
const LANGUAGES: [(&str, &str, &str); 4] = [
    ("web", "javascript-typescript", "JavaScript and TypeScript"),
    ("python", "python", "Python"),
    ("workflows", "actions", "GitHub Actions workflows"),
    ("rust", "rust", "Rust"),
];

/// Build the workflow.
pub fn codeql() -> Workflow {
    let workflow = Workflow::new("CodeQL daily")
        .permissions(Permissions {
            contents: Some(Level::Read),
            ..Default::default()
        })
        .on(Event::default()
            .add_schedule(Schedule::new(DAILY))
            .workflow_dispatch(WorkflowDispatch::default()));
    LANGUAGES
        .into_iter()
        .fold(workflow, |workflow, (id, language, name)| {
            workflow.add_job(id, analyze(language, name))
        })
}

/// Read one language's sources, without a full build, and upload the findings.
fn analyze(language: &str, name: &str) -> Job {
    Job::default()
        .name(format!("Analyze {name}"))
        .timeout_minutes(JOB_MINUTES)
        .runs_on(runners::GITHUB_LINUX)
        .permissions(Permissions {
            contents: Some(Level::Read),
            security_events: Some(Level::Write),
            ..Default::default()
        })
        .add_step(steps::checkout(false, false))
        .add_step(
            GithubCodeqlActionInit::new("Prepare CodeQL")
                .languages(language)
                .build_mode("none")
                .queries("security-extended"),
        )
        .add_step(
            GithubCodeqlActionAnalyze::new("Analyze").category(format!("/language:{language}")),
        )
}
