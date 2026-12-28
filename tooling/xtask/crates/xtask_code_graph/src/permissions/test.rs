use super::*;
use crate::fixture::{self, MANIFEST};

const READ: &str = "\"capability\": \"documents.write\"";

#[test]
fn a_new_permission_is_explained_by_what_needs_it() {
    let mut before = fixture::files(&[]);
    before.remove(MANIFEST);
    let base = fixture::linked(&before);
    let files = fixture::files(&[]);
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };

    let found = changes(&base, &revision, Locale::En);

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
    let base = fixture::linked(&fixture::files(&[]));

    let found = changes(&base, &revision, Locale::En);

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

    assert_eq!(changes(&linked, &revision, Locale::En), []);
}

#[test]
fn a_removed_extension_gives_its_permissions_back() {
    let base = fixture::linked(&fixture::files(&[]));
    let mut files = fixture::files(&[]);
    files.remove(MANIFEST);
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };

    let found = changes(&base, &revision, Locale::En);

    let report = found.first().expect("one extension");
    assert!(report.is_removed);
    assert_eq!(report.removed, ["documents.write"]);
}

#[test]
fn a_manifest_that_does_not_parse_is_named() {
    let files = fixture::files(&[(MANIFEST, "{\"id\": \"rox.notes\", \"version\": 1}")]);
    let snapshot = fixture::snapshot(&files);
    let linked = fixture::linked(&files);
    let base = fixture::linked(&fixture::files(&[]));
    let revision = Revision {
        snapshot: &snapshot,
        linked: &linked,
    };

    // Not known is not the same as removed.
    assert_eq!(changes(&base, &revision, Locale::En), []);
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
        !permission
            .warnings
            .iter()
            .any(|w| w.contains("the text reason.read is missing")),
        "{:?}",
        permission.warnings
    );
}
