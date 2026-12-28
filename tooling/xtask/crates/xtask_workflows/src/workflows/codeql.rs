//! `CodeQL` — GitHub's security analysis of `main`, once a day. Its findings
//! appear under Security, Code scanning. Generated into `codeql.yml`.
//!
//! GitHub's own setup of the same analysis always runs on pull requests and
//! pushes too. It must stay off: while it is on, GitHub refuses the results this
//! workflow uploads.

use gh_workflow::{Event, Job, Level, Permissions, Schedule, Step, Workflow, WorkflowDispatch};

use crate::workflows::actions::{GithubCodeqlActionAnalyze, GithubCodeqlActionInit};
use crate::workflows::{runners, steps};

#[cfg(test)]
mod test;

/// 01:17 UTC: done before the nightly `Main Tests` start at 03:00, and off the
/// full hour, when GitHub starts schedules late.
const DAILY: &str = "17 1 * * *";

/// JavaScript and TypeScript take about 25 minutes, Rust more than 40.
const JOB_MINUTES: u32 = 180;

/// A CodeQL language: its job id, its name for CodeQL, and what a reader calls it.
const LANGUAGES: [(&str, &str, &str); 3] = [
    ("web", "javascript-typescript", "JavaScript and TypeScript"),
    ("python", "python", "Python"),
    ("workflows", "actions", "GitHub Actions workflows"),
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
            workflow.add_job(
                id,
                checkout(name)
                    .add_step(prepare(language))
                    .add_step(analyze(language)),
            )
        })
        .add_job("rust", rust())
}

/// Reading the whole Rust workspace needs more than the 16 GB of GitHub's
/// machine, which otherwise stops answering after 12 minutes. The swap file
/// takes the rest, on disk that the machine's unused toolkits give up.
fn rust() -> Job {
    checkout("Rust")
        .add_step(Step::new("Add 16 GB of swap").run(
            "sudo rm -rf /usr/local/lib/android /usr/share/dotnet /opt/ghc /usr/local/.ghcup\n\
             sudo swapoff -a\n\
             sudo fallocate -l 16G /swap-codeql\n\
             sudo chmod 600 /swap-codeql\n\
             sudo mkswap /swap-codeql\n\
             sudo swapon /swap-codeql\n\
             free -m\n\
             df -h /",
        ))
        .add_step(prepare("rust"))
        .add_step(analyze("rust").threads("2").ram("10000"))
}

/// The job of one language, up to its sources.
fn checkout(name: &str) -> Job {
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
}

/// Read the language's sources, without a full build.
fn prepare(language: &str) -> GithubCodeqlActionInit {
    GithubCodeqlActionInit::new("Prepare CodeQL")
        .languages(language)
        .build_mode("none")
        .queries("security-extended")
}

/// Look for security problems and upload the findings.
fn analyze(language: &str) -> GithubCodeqlActionAnalyze {
    GithubCodeqlActionAnalyze::new("Analyze").category(format!("/language:{language}"))
}
