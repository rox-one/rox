use std::path::PathBuf;

use super::{BundleFile, CompletionRecord};

#[test]
fn record_with_files_round_trips() {
    let record = CompletionRecord::new(
        "desktop-2026-01".to_string(),
        42,
        vec![
            BundleFile {
                path: PathBuf::from("index.html"),
                size: 120,
            },
            BundleFile {
                path: PathBuf::from("assets/startup 1.js"),
                size: 0,
            },
        ],
    )
    .unwrap();

    let rendered = record.render();

    assert_eq!(
        rendered,
        "signed desktop-2026-01\n42\nfiles 2\n120 index.html\n0 assets/startup 1.js\n"
    );
    assert_eq!(CompletionRecord::parse(&rendered), Some(record));
}

#[test]
fn unsigned_legacy_records_are_rejected() {
    assert_eq!(CompletionRecord::parse("42"), None);
    assert_eq!(CompletionRecord::parse("42\nfiles 0\n"), None);
}

#[test]
fn truncated_or_malformed_records_are_rejected() {
    for contents in [
        "",
        "not-a-build",
        "signed \n42\nfiles 0\n",
        "signed key\nnot-a-build\nfiles 0\n",
        "42\n",
        "42\nfiles 2\n120 index.html",
        "42\nfiles 2\n120 index.html\n",
        "42\nfiles 1\n120 index.html\n7 extra.js\n",
        "42\nfiles 1\n120\n",
        "42\nfiles 1\nabc index.html\n",
        "42\nfiles x\n",
        "42\nfiles 18446744073709551615\n120 index.html\n",
        "42\n120 index.html\n",
    ] {
        assert_eq!(CompletionRecord::parse(contents), None, "{contents:?}");
    }
}

#[test]
fn file_names_that_break_the_line_format_are_refused() {
    let result = CompletionRecord::new(
        "desktop-2026-01".to_string(),
        42,
        vec![BundleFile {
            path: PathBuf::from("assets/a\nb.js"),
            size: 1,
        }],
    );

    assert!(result.is_err());
}
