use super::*;
use crate::fixture::{self, REPOSITORY, SERVICE};
use crate::walk::{self, Direction};

fn explain(linked: &Linked, from: &str, to: &str) -> Vec<String> {
    let graph = &linked.graph;
    let start = graph.find(from).unwrap_or_else(|| panic!("no node {from}"));
    let end = graph.find(to).unwrap_or_else(|| panic!("no node {to}"));

    walk::reach(graph, [start], Direction::Dependencies, walk::is_code).explain(end)
}

#[test]
fn an_sdk_method_leads_to_the_table_it_deletes_from() {
    let linked = fixture::linked(&fixture::files(&[]));

    assert_eq!(
        explain(
            &linked,
            "packages/sdk/src/notes.ts#Notes.remove",
            "effect:deletes:rows of notes"
        ),
        [
            "packages/sdk/src/notes.ts#Notes.remove --requests--> route:storage DELETE /notes/{id} (line 3)",
            "route:storage DELETE /notes/{id} --serves--> crates/notes/inbound/src/lib.rs#delete_note (crates/notes/inbound/src/lib.rs:9, declared)",
            "crates/notes/inbound/src/lib.rs#delete_note --calls--> crates/notes/core/src/lib.rs#NoteService::remove (line 11)",
            "crates/notes/core/src/lib.rs#NoteService::remove --calls--> crates/notes/core/src/lib.rs#NoteRepository::delete (line 11)",
            "crates/notes/core/src/lib.rs#NoteRepository::delete --dispatches--> crates/notes/outbound/src/lib.rs#PgNotes::delete (crates/notes/outbound/src/lib.rs:12)",
            "crates/notes/outbound/src/lib.rs#PgNotes::delete --has_effect--> effect:deletes:rows of notes (line 13)",
        ]
    );
}

#[test]
fn a_table_leads_to_its_migration() {
    let linked = fixture::linked(&fixture::files(&[]));

    let migration = format!("migration:{}", fixture::MIGRATION);
    assert!(!explain(&linked, "table:notes", &migration).is_empty());
}

#[test]
fn a_name_that_leads_nowhere_is_a_gap_with_its_line() {
    let text = fixture::edited(
        SERVICE,
        "self.notes.delete(id);",
        "crate::missing::run(id);",
    );
    let linked = fixture::linked(&fixture::files(&[(SERVICE, &text)]));

    let gaps: Vec<_> = linked
        .gaps
        .iter()
        .map(|gap| (gap.kind, gap.text.as_str(), gap.line))
        .collect();
    assert_eq!(gaps, [(GapKind::UnresolvedName, "crate::missing::run", 11)]);
}

#[test]
fn sql_built_at_run_time_is_a_gap() {
    let text = fixture::edited(
        REPOSITORY,
        "sqlx::query!(\"DELETE FROM notes WHERE id = $1\", id);",
        "let sql = build(id);\n        sqlx::query(&sql);",
    );
    let linked = fixture::linked(&fixture::files(&[(REPOSITORY, &text)]));

    assert!(
        linked
            .gaps
            .iter()
            .any(|gap| gap.kind == GapKind::DynamicSql)
    );
}

#[test]
fn a_handler_nobody_wrote_is_a_gap() {
    let linked = fixture::linked(&fixture::files(&[(
        "apps/web/src/extensions/rox.notes/index.ts",
        "export default defineExtension(manifest, { handlers: {} });\n",
    )]));

    assert!(
        linked
            .gaps
            .iter()
            .any(|gap| gap.kind == GapKind::MissingHandler && gap.text == "tidy")
    );
}

#[test]
fn a_table_nothing_creates_is_a_gap_and_no_effect() {
    let text = fixture::edited(REPOSITORY, "DELETE FROM notes", "DELETE FROM the");
    let linked = fixture::linked(&fixture::files(&[(REPOSITORY, &text)]));

    assert!(linked.graph.find("table:the").is_none());
    assert!(linked.graph.find("effect:deletes:rows of the").is_none());
    assert!(
        linked
            .gaps
            .iter()
            .any(|gap| gap.kind == GapKind::UnknownTable && gap.text == "the")
    );
}

#[test]
fn a_field_and_a_base_class_say_what_a_typescript_call_runs() {
    let linked = fixture::linked(&fixture::files(&[
        (
            "packages/sdk/src/notes.ts",
            "class Entity {\n  protected async mutate(run: Run) {}\n}\nexport class Notes extends Entity {\n  remove(id: string) {\n    return this.mutate((c) => c.storage.deleteNote({ path: { id } }));\n  }\n}\n",
        ),
        (
            "packages/sdk/src/folder.ts",
            "import { Notes } from './notes';\n\nexport class Folder {\n  constructor(readonly notes: Notes) {}\n}\n\nexport class Shelf {\n  constructor(private readonly folder: Folder) {}\n\n  clear() {\n    return this.folder.notes.remove('1');\n  }\n}\n\nexport function empty(folder: Folder | undefined) {\n  return folder?.notes.remove('1');\n}\n",
        ),
    ]));

    let remove = "packages/sdk/src/notes.ts#Notes.remove";
    assert_eq!(
        explain(&linked, remove, "packages/sdk/src/notes.ts#Entity.mutate").len(),
        1
    );
    assert_eq!(
        explain(&linked, remove, "route:storage DELETE /notes/{id}"),
        [
            "packages/sdk/src/notes.ts#Notes.remove --requests--> route:storage DELETE /notes/{id} (line 6, inferred)"
        ]
    );
    for caller in ["Shelf.clear", "empty"] {
        let caller = format!("packages/sdk/src/folder.ts#{caller}");
        assert_eq!(explain(&linked, &caller, remove).len(), 1, "{caller}");
    }
}

#[test]
fn an_outside_name_seen_through_the_parent_module_is_no_gap() {
    let service = fixture::edited(SERVICE, "self.notes.delete(id);", "Uuid::now_v7();");
    let service = format!("use uuid::Uuid;\n{service}");
    let test = "use super::*;\n\nfn id() -> Uuid {\n    Uuid::now_v7()\n}\n";
    let manifest = "[package]\nname = \"notes_core\"\n[dependencies]\nuuid = \"1\"\n";
    let linked = fixture::linked(&fixture::files(&[
        (SERVICE, &service),
        ("crates/notes/core/src/test.rs", test),
        ("crates/notes/core/Cargo.toml", manifest),
    ]));

    let gaps: Vec<_> = linked.gaps.iter().map(|gap| gap.text.as_str()).collect();
    assert!(!gaps.contains(&"Uuid::now_v7"), "{gaps:?}");
}

#[test]
fn sql_in_a_typescript_template_names_its_tables() {
    let path = "services/files/src/index.ts";
    let text = "export async function clear(id: string) {\n  await sql`DELETE FROM drafts\n    WHERE id = ${id}`;\n  await db.query(`SELECT id FROM ${table}`);\n}\n";
    let linked = fixture::linked(&fixture::files(&[(path, text)]));
    let graph = &linked.graph;
    let node = graph.find(&format!("{path}#clear")).expect("the function");

    let touched: Vec<_> = graph
        .outgoing(node)
        .filter_map(|e| graph.nodes.get(e.to))
        .map(|n| n.id.as_str())
        .collect();
    assert!(touched.contains(&"table:drafts"), "{touched:?}");
    assert!(
        touched.iter().any(|id| id.starts_with("effect:deletes")),
        "{touched:?}"
    );
    let gaps: Vec<_> = linked
        .gaps
        .iter()
        .filter(|g| g.node == node && g.kind == GapKind::DynamicSql)
        .map(|g| g.line)
        .collect();
    assert_eq!(gaps, [4]);
}

#[test]
fn a_request_with_a_query_string_sends_data() {
    let path = "crates/notes/outbound/src/calendar.rs";
    let text = "pub async fn remove(client: &Client) {\n    client.delete(URL).bearer_auth(token()).query(&[(\"a\", \"b\")]).send().await;\n}\n";
    let linked = fixture::linked(&fixture::files(&[(path, text)]));
    let graph = &linked.graph;
    let node = graph.find(&format!("{path}#remove")).expect("the function");

    assert!(
        graph
            .outgoing(node)
            .filter_map(|e| graph.nodes.get(e.to))
            .any(|n| n.id.starts_with("effect:sends_data"))
    );
}

#[test]
fn web_only_manifests_are_included_without_overriding_canonical_extensions() {
    let web_only_path = "apps/web/src/extensions/rox.markdown/rox-extension.json";
    let web_only_manifest = r#"{
      "id": "rox.markdown",
      "version": "0.1.0",
      "locales": { "namespace": "extMarkdown" },
      "contributions": [
        { "kind": "documentProvider", "id": "markdown", "handler": "markdownEditor" }
      ],
      "permissions": [
        { "capability": "documents.read", "reasonKey": "perm_documents_read_reason" }
      ]
    }"#;
    let web_only_index = "apps/web/src/extensions/rox.markdown/index.ts";
    let web_only_code = "import manifest from './rox-extension.json';\nimport { markdownEditor } from './editor';\nexport default defineExtension(manifest, { handlers: { markdownEditor } });\n";
    let web_only_editor = "apps/web/src/extensions/rox.markdown/editor.ts";
    let web_only_editor_code = "export function markdownEditor() { return 'ok'; }\n";

    let duplicate_web_path = "apps/web/src/extensions/rox.notes/rox-extension.json";
    let duplicate_web_manifest = r#"{
      "id": "rox.notes",
      "version": "9.9.9",
      "locales": { "namespace": "extNotes" },
      "permissions": [
        { "capability": "files.read", "reasonKey": "reason.read" }
      ]
    }"#;

    let previous_web_path = "apps/web/src/extensions/rox.archived/previous/rox-extension.json";
    let previous_web_manifest = r#"{ "id": "rox.archived", "version": "0.1.0" }"#;

    let files = fixture::files(&[
        (web_only_path, web_only_manifest),
        (web_only_index, web_only_code),
        (web_only_editor, web_only_editor_code),
        (duplicate_web_path, duplicate_web_manifest),
        (previous_web_path, previous_web_manifest),
    ]);
    let linked = fixture::linked(&files);

    // Web-only manifest is registered and its handler is linked.
    assert!(linked.manifests.contains_key("rox.markdown"));
    let markdown_node = linked
        .graph
        .find("extension:rox.markdown")
        .and_then(|id| linked.graph.nodes.get(id))
        .expect("web-only extension node");
    assert_eq!(markdown_node.file.as_deref(), Some(web_only_path));

    let contribution = linked
        .graph
        .find("contribution:rox.markdown/markdown")
        .expect("web-only contribution node");
    let handled_by: Vec<_> = linked
        .graph
        .outgoing(contribution)
        .filter(|e| e.kind == EdgeKind::HandledBy)
        .filter_map(|e| linked.graph.nodes.get(e.to))
        .map(|n| n.id.as_str())
        .collect();
    assert!(
        handled_by.contains(&"apps/web/src/extensions/rox.markdown/editor.ts#markdownEditor"),
        "{handled_by:?}"
    );

    // Canonical `extensions/` manifest wins over `apps/web/src/extensions/` mirror.
    let notes = linked
        .manifests
        .get("rox.notes")
        .expect("canonical rox.notes manifest");
    assert_eq!(notes.version, "1.0.0");
    let notes_node = linked
        .graph
        .find("extension:rox.notes")
        .and_then(|id| linked.graph.nodes.get(id))
        .expect("canonical extension node");
    assert_eq!(notes_node.file.as_deref(), Some(fixture::MANIFEST));

    // Archived `/previous/` manifest under `apps/web/src/extensions/` is ignored.
    assert!(!linked.manifests.contains_key("rox.archived"));
}

#[test]
fn dynamodb_batch_write_item_only_marks_deletes_beside_delete_request() {
    let code = r#"
use aws_sdk_dynamodb::Client;

pub async fn put_batch(client: &Client) {
    let _ = client.batch_write_item().put_request().send().await;
}

pub async fn delete_batch(client: &Client) {
    let _ = client.batch_write_item().delete_request().send().await;
}
"#;
    let files = fixture::files(&[
        ("crates/ddb/Cargo.toml", "[package]\nname = \"ddb\"\n"),
        ("crates/ddb/src/lib.rs", code),
    ]);
    let linked = fixture::linked(&files);

    let has_delete = |fn_name: &str| {
        let node = linked
            .graph
            .find(&format!("crates/ddb/src/lib.rs#{fn_name}"))
            .expect("function node");
        linked
            .graph
            .outgoing(node)
            .filter_map(|e| linked.graph.nodes.get(e.to))
            .any(|n| n.id.starts_with("effect:deletes"))
    };

    assert!(!has_delete("put_batch"));
    assert!(has_delete("delete_batch"));
}

#[test]
fn direct_model_sdk_calls_are_inferred_without_generic_create_calls() {
    let path = "apps/web/src/models.ts";
    let code = r#"
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import { embed, embedMany, generateImage, experimental_transcribe, experimental_generateSpeech } from "ai";

export async function chat(api: OpenAI) { return api.chat.completions.create({}); }
export async function embedding(api: OpenAI) { return api.embeddings.create({}); }
export async function speech(api: OpenAI) { return api.audio.speech.create({}); }
export async function anthropic(api: Anthropic) { return api.messages.create({}); }
export async function google(api: GoogleGenAI) { return api.models.generateContent({}); }
export async function sdkEmbed() { return embed({}); }
export async function sdkEmbedMany() { return embedMany({}); }
export async function sdkImage() { return generateImage({}); }
export async function sdkTranscribe() { return experimental_transcribe({}); }
export async function sdkSpeech() { return experimental_generateSpeech({}); }
export async function ordinary(db: Db) { return db.tasks.create({}); }
"#;
    let linked = fixture::linked(&fixture::files(&[(path, code)]));
    let graph = &linked.graph;
    let has_paid_call = |name| {
        let node = graph.find(&format!("{path}#{name}")).expect("function");
        graph
            .outgoing(node)
            .filter_map(|edge| graph.nodes.get(edge.to))
            .any(|node| node.id.starts_with("effect:paid_llm"))
    };
    for name in [
        "chat",
        "embedding",
        "speech",
        "anthropic",
        "google",
        "sdkEmbed",
        "sdkEmbedMany",
        "sdkImage",
        "sdkTranscribe",
        "sdkSpeech",
    ] {
        assert!(has_paid_call(name), "{name}");
    }
    assert!(!has_paid_call("ordinary"));
}

#[test]
fn rust_vendor_sdk_and_speech_gateway_are_inferred() {
    let vendor = "crates/openai/src/lib.rs";
    let speech = "services/agent_harness_service/src/speech_gateway.rs";
    let linked = fixture::linked(&fixture::files(&[
        ("crates/openai/Cargo.toml", "[package]\nname = \"openai\"\n"),
        (
            vendor,
            "use async_openai::Client; pub async fn chat(client: Client) { client.chat().create(request).await; }",
        ),
        (
            "services/agent_harness_service/Cargo.toml",
            "[package]\nname = \"agent_harness_service\"\n",
        ),
        (
            speech,
            "pub async fn connect() { connect_async_with_config(request, None, false).await; }",
        ),
    ]));
    let graph = &linked.graph;
    for (path, name) in [(vendor, "chat"), (speech, "connect")] {
        let id = graph.find(&format!("{path}#{name}")).expect("function");
        assert!(
            graph
                .outgoing(id)
                .filter_map(|edge| graph.nodes.get(edge.to))
                .any(|node| node.id.starts_with("effect:paid_llm")),
            "{path}#{name}"
        );
    }
}
