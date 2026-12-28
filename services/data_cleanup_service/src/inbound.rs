//! The command line: grammar, confirmation, and rendering.

#[cfg(test)]
mod test;

use std::io::{BufRead, IsTerminal, Write};

use clap::Parser;

use crate::domain::{Job, JobReport, Mode};

/// Counts or erases data whose retention time is over.
///
/// Without --execute it only counts and lists, on read-only database sessions.
#[derive(Debug, Parser)]
#[command(name = "data_cleanup")]
pub struct Cli {
    /// The kinds of data to clear, in the order to clear them.
    #[arg(value_enum, required = true)]
    pub jobs: Vec<Job>,
    /// Erase what is due instead of only listing it.
    #[arg(long)]
    pub execute: bool,
    /// Erase without asking, for a timer.
    #[arg(long, requires = "execute")]
    pub yes: bool,
    /// The most items each job erases.
    #[arg(long, default_value_t = 500, value_parser = clap::value_parser!(u32).range(1..=10_000))]
    pub limit: u32,
    /// The most items each job lists.
    #[arg(long, default_value_t = 20, value_parser = clap::value_parser!(u32).range(0..=10_000))]
    pub list: u32,
    /// Start no new item after this many seconds.
    #[arg(long, default_value_t = 600, value_parser = clap::value_parser!(u64).range(60..=7_200))]
    pub max_seconds: u64,
    /// Print the report as one JSON document.
    #[arg(long)]
    pub json: bool,
}

impl Cli {
    /// Whether this run erases.
    pub fn mode(&self) -> Mode {
        if self.execute {
            Mode::Erase
        } else {
            Mode::Preview
        }
    }

    /// The jobs in the order given, each once.
    pub fn distinct_jobs(&self) -> Vec<Job> {
        let mut jobs = Vec::with_capacity(self.jobs.len());
        for job in &self.jobs {
            if !jobs.contains(job) {
                jobs.push(*job);
            }
        }
        jobs
    }
}

/// Whether the erase may go ahead: `--yes`, or "erase" typed at a terminal.
pub fn confirmed(cli: &Cli, target: &str) -> bool {
    if cli.yes {
        return true;
    }
    let stdin = std::io::stdin();
    if !stdin.is_terminal() {
        eprintln!("data_cleanup: refusing to erase without --yes when not at a terminal");
        return false;
    }
    eprintln!(
        "This erases up to {} items per job for good in {target}: {}",
        cli.limit,
        cli.distinct_jobs()
            .into_iter()
            .map(job_name)
            .collect::<Vec<_>>()
            .join(", ")
    );
    eprint!("Type erase to go on: ");
    let _ = std::io::stderr().flush();
    says_erase(&mut stdin.lock())
}

fn says_erase(input: &mut impl BufRead) -> bool {
    let mut answer = String::new();
    input.read_line(&mut answer).is_ok() && answer.trim() == "erase"
}

/// The job's name on the command line.
pub fn job_name(job: Job) -> String {
    clap::ValueEnum::to_possible_value(&job)
        .map(|value| value.get_name().to_string())
        .unwrap_or_default()
}

/// The report for a person to read.
pub fn render_text(reports: &[JobReport]) -> String {
    let mut out = String::new();
    for report in reports {
        out.push_str(&job_name(report.job));
        if let Some(due) = &report.due {
            out.push_str(&format!(": {} due", due.count));
            if due.held > 0 {
                out.push_str(&format!(", {} held", due.held));
            }
        }
        if let Some(erased) = &report.erased {
            out.push_str(&format!(
                "; {} erased, {} queued, {} failed",
                erased.erased,
                erased.queued,
                erased.failed.len()
            ));
        }
        if report.stopped_by_error {
            out.push_str("; stopped by an error, see the log");
        }
        out.push('\n');
        for candidate in report.due.iter().flat_map(|due| &due.oldest) {
            let since = candidate
                .since
                .map(|since| since.format("%Y-%m-%d %H:%M UTC").to_string())
                .unwrap_or_else(|| "-".to_string());
            out.push_str(&format!("  {}  {since}\n", candidate.id));
        }
        for id in report.erased.iter().flat_map(|erased| &erased.failed) {
            out.push_str(&format!("  failed: {id}\n"));
        }
    }
    out
}
