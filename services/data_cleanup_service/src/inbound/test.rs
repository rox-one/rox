use clap::CommandFactory;

use super::*;
use crate::domain::{Candidate, Due, Erased};

#[test]
fn grammar_is_valid() {
    Cli::command().debug_assert();
}

#[test]
fn a_bare_run_only_previews() {
    let cli = Cli::try_parse_from(["data_cleanup", "chats", "documents"]).unwrap();
    assert_eq!(cli.mode(), Mode::Preview);
    assert_eq!(cli.distinct_jobs(), vec![Job::Chats, Job::Documents]);
}

#[test]
fn a_repeated_job_runs_once_in_its_first_place() {
    let cli = Cli::try_parse_from(["data_cleanup", "projects", "chats", "projects"]).unwrap();
    assert_eq!(cli.distinct_jobs(), vec![Job::Projects, Job::Chats]);
}

#[test]
fn unsafe_or_empty_invocations_are_refused() {
    for args in [
        &["data_cleanup"][..],
        &["data_cleanup", "everything"],
        &["data_cleanup", "chats", "--yes"],
        &["data_cleanup", "chats", "--limit", "0"],
        &["data_cleanup", "chats", "--limit", "10001"],
    ] {
        assert!(Cli::try_parse_from(args).is_err(), "{args:?} should fail");
    }
}

#[test]
fn only_the_whole_word_confirms() {
    assert!(says_erase(&mut "erase\n".as_bytes()));
    for answer in ["", "\n", "y\n", "yes\n", "erase all\n"] {
        assert!(!says_erase(&mut answer.as_bytes()), "{answer:?}");
    }
}

#[test]
fn text_report_counts_lists_and_names_failures() {
    let report = JobReport {
        job: Job::CrmTrash,
        due: Some(Due {
            count: 3,
            held: 1,
            oldest: vec![Candidate {
                id: "one".to_string(),
                since: Some("2026-01-02T03:04:05Z".parse().unwrap()),
            }],
        }),
        erased: Some(Erased {
            erased: 2,
            queued: 0,
            failed: vec!["three".to_string()],
        }),
        stopped_by_error: false,
    };
    assert!(!report.succeeded());
    assert_eq!(
        render_text(&[report]),
        "crm-trash: 3 due, 1 held; 2 erased, 0 queued, 1 failed\n  one  2026-01-02 03:04 UTC\n  failed: three\n"
    );
}
