use super::*;
use crate::fixture::{self, MANIFEST};

const READ: &str = "\"capability\": \"documents.write\"";

fn compare(
    before: &BTreeMap<String, String>,
    head: &Revision,
    locale: Locale,
    changed_files: &[FileChange],
) -> Vec<ExtensionReport> {
    let snapshot = fixture::snapshot(before);
    let linked = fixture::linked(before);
    let base = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };
    changes(&base, head, locale, changed_files)
}

#[test]
fn a_new_permission_is_explained_by_what_needs_it() {
    let mut before = fixture::files(&[]);
    before.remove(MANIFEST);
    let files = fixture::files(&[]);
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };

    let found = compare(&before, &revision, Locale::En, &[]);

    assert_eq!(found.len(), 1);
    let report = found.first().expect("one extension");
    assert!(report.is_new);
    let permission = report.added.first().expect("one permission");
    assert_eq!(permission.capability, "documents.write");
    assert_eq!(permission.reason.as_deref(), Some("To tidy your notes."));
    let used = permission.used_by.first().expect("one use");
    assert_eq!(used.title.as_deref(), Some("Tidy notes"));
    assert_eq!(used.effects, ["sends_data:HTTP request (web)"]);
    assert_eq!(used.effect_paths.len(), 1);
    let path = used.effect_paths.first().expect("one effect path");
    assert_eq!(path.effect, "sends_data:HTTP request (web)");
    assert_eq!(path.steps, 1);
    assert_eq!(path.why.len(), 1);
    assert!(
        path.why[0].contains("apps/web/src/extensions/rox.notes/tidy.ts#tidy")
            && path.why[0].contains("--has_effect--> effect:sends_data:HTTP request (web)"),
        "{:?}",
        path.why
    );
    assert_eq!(
        permission.warnings,
        ["tool tidy is declared read-only but needs documents.write"]
    );

    let expected = format!("  - reaches {}\n    {}", path.effect, path.why[0]);
    let rendered = crate::report::permissions(&Answer {
        extensions: found,
        unread: linked.unread_manifests.clone(),
    });
    assert!(rendered.contains(&expected), "{rendered}");
}

#[test]
fn a_permission_nothing_needs_is_pointed_out() {
    let text = fixture::edited(MANIFEST, READ, "\"capability\": \"files.read\"");
    let files = fixture::files(&[(MANIFEST, &text)]);
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };
    let before = fixture::files(&[]);

    let found = compare(&before, &revision, Locale::En, &[]);

    let report = found.first().expect("one extension");
    assert_eq!(report.removed, ["documents.write"]);
    let permission = report.added.first().expect("one permission");
    assert_eq!(
        permission.warnings,
        ["no part of the extension declares that it needs this capability"]
    );
}

#[test]
fn an_unchanged_extension_is_not_reported() {
    let files = fixture::files(&[]);
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };

    assert_eq!(compare(&files, &revision, Locale::En, &[]), []);
}

#[test]
fn a_removed_extension_gives_its_permissions_back() {
    let before = fixture::files(&[]);
    let mut files = fixture::files(&[]);
    files.remove(MANIFEST);
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };

    let found = compare(&before, &revision, Locale::En, &[]);

    let report = found.first().expect("one extension");
    assert!(report.is_removed);
    assert_eq!(report.removed, ["documents.write"]);
}

#[test]
fn a_manifest_that_does_not_parse_is_named() {
    let files = fixture::files(&[(MANIFEST, "{\"id\": \"rox.notes\", \"version\": 1}")]);
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let before = fixture::files(&[]);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };

    // Not known is not the same as removed.
    assert_eq!(compare(&before, &revision, Locale::En, &[]), []);
    assert_eq!(Vec::from_iter(linked.unread_manifests), [MANIFEST]);
}

#[test]
fn web_only_extension_without_locales_reports_permissions() {
    let manifest_path = "apps/web/src/extensions/rox.markdown/rox-extension.json";
    let manifest = r#"{
      "id": "rox.markdown",
      "version": "0.1.0",
      "locales": { "namespace": "extMarkdown" },
      "contributions": [
        {
          "kind": "tool",
          "id": "render",
          "handler": "render",
          "titleKey": "tool.render",
          "requires": ["documents.read"]
        }
      ],
      "permissions": [
        { "capability": "documents.read", "reasonKey": "reason.read" }
      ]
    }"#;
    let files = fixture::files(&[(manifest_path, manifest)]);
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };

    let report = all(&revision, "rox.markdown", Locale::En).expect("web-only extension report");
    assert_eq!(report.extension, "rox.markdown");
    assert_eq!(report.added.len(), 1);
    let permission = report.added.first().expect("one permission");
    assert_eq!(permission.capability, "documents.read");
    assert_eq!(permission.reason, None);
    assert!(
        permission
            .warnings
            .iter()
            .any(|w| w.contains("reason reason.read is unverified")),
        "{:?}",
        permission.warnings
    );
}

#[test]
fn web_only_locale_reasons_and_titles_are_read_from_default_export() {
    let manifest = r#"{
      "id": "rox.markdown",
      "version": "0.1.0",
      "locales": { "namespace": "extMarkdown" },
      "contributions": [
        { "kind": "tool", "id": "render", "titleKey": "tool.render", "requires": ["documents.read"] }
      ],
      "permissions": [
        { "capability": "documents.read", "reasonKey": "reason.read" }
      ]
    }"#;
    let manifest_path = "apps/web/src/extensions/rox.markdown/rox-extension.json";
    let locale_path = "apps/web/src/lib/i18n/locales/ru/extMarkdown.ts";
    let en_path = "apps/web/src/lib/i18n/locales/en/extMarkdown.ts";
    let before = fixture::files(&[
        (manifest_path, manifest),
        (
            locale_path,
            "export default { 'reason.read': 'Читать', 'tool.render': 'Открыть' };",
        ),
        (
            en_path,
            "export default { 'reason.read': 'Read', 'tool.render': 'Open' };",
        ),
    ]);
    let snapshot = fixture::snapshot(&before);
    let linked = fixture::linked(&before);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };
    let report = all(&revision, "rox.markdown", Locale::Ru).expect("web locale");
    let permission = &report.added[0];
    assert_eq!(permission.reason.as_deref(), Some("Читать"));
    assert_eq!(permission.used_by[0].title.as_deref(), Some("Открыть"));

    let mut files = before.clone();
    files.insert(
        locale_path.to_string(),
        "export default { 'tool.render': 'Открыть' };".to_string(),
    );
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };
    let reports = compare(&before, &revision, Locale::Ru, &[]);
    assert_eq!(reports.len(), 1);
    let permission = &reports[0].added[0];
    assert_eq!(permission.reason, None);
    assert!(
        permission
            .warnings
            .iter()
            .any(|w| w.contains("the text reason.read is missing"))
    );
    assert_eq!(compare(&before, &revision, Locale::En, &[]), []);
}

#[test]
fn a_canonical_locale_only_reason_change_is_reported() {
    let path = "extensions/locales/en/ext-notes.json";
    let before = fixture::files(&[]);
    let files = fixture::files(&[(path, r#"{"tool.tidy": "Tidy notes"}"#)]);
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };
    let reports = compare(&before, &revision, Locale::En, &[]);
    let permission = &reports[0].added[0];
    assert_eq!(permission.reason, None);
    assert!(
        permission
            .warnings
            .iter()
            .any(|w| w.contains("the text reason.write is missing"))
    );
}

#[test]
fn a_changed_unreadable_locale_is_not_reported_as_unchanged() {
    let path = "extensions/locales/en/ext-notes.json";
    let before = fixture::files(&[(path, "{")]);
    let files = fixture::files(&[(path, "[")]);
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };
    let changed = FileChange {
        old_path: Some(path.to_string()),
        new_path: Some(path.to_string()),
        old_lines: Vec::new(),
        new_lines: Vec::new(),
    };
    let reports = compare(&before, &revision, Locale::En, &[changed]);
    assert_eq!(reports.len(), 1);
    assert!(
        reports[0].added[0]
            .warnings
            .iter()
            .any(|w| w.contains("reason reason.write is unverified"))
    );
}

#[test]
fn the_reason_key_change_is_reported_without_a_grant_change() {
    let before = fixture::files(&[]);
    let manifest = fixture::edited(MANIFEST, "reason.write", "reason.unknown");
    let files = fixture::files(&[(MANIFEST, &manifest)]);
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };
    let reports = compare(&before, &revision, Locale::En, &[]);
    assert_eq!(reports.len(), 1);
    assert_eq!(reports[0].removed, Vec::<String>::new());
    let permission = &reports[0].added[0];
    assert_eq!(permission.reason, None);
    assert!(
        permission
            .warnings
            .iter()
            .any(|w| w.contains("reason.unknown is missing"))
    );
}
