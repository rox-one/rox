use super::*;

fn uses(sql: &str) -> Vec<(String, TableAction)> {
    table_uses(sql, 1)
        .into_iter()
        .map(|used| (used.table, used.action))
        .collect()
}

#[test]
fn each_statement_names_its_tables() {
    assert_eq!(
        uses("INSERT INTO a SELECT * FROM b JOIN public.c ON true"),
        [
            ("a".to_string(), TableAction::Writes),
            ("b".to_string(), TableAction::Reads),
            ("c".to_string(), TableAction::Reads),
        ]
    );
}

#[test]
fn a_common_table_expression_is_not_a_table() {
    assert_eq!(
        uses("WITH gone AS (DELETE FROM a RETURNING id) SELECT id FROM gone"),
        [("a".to_string(), TableAction::Deletes)]
    );
}

#[test]
fn marking_rows_as_deleted_is_told_from_writing_and_deleting() {
    assert_eq!(
        uses("UPDATE a SET deleted_at = now() WHERE id = 1"),
        [("a".to_string(), TableAction::SoftDeletes)]
    );
}

#[test]
fn comments_and_strings_hold_no_tables() {
    assert_eq!(
        uses("-- DELETE FROM a\nSELECT 'DROP TABLE b' FROM c"),
        [("c".to_string(), TableAction::Reads)]
    );
}

#[test]
fn prose_is_not_sql() {
    assert!(!looks_like_sql("Select a file from the list"));
    assert!(!looks_like_sql("truncate text-sm"));
    assert!(looks_like_sql("select id from files"));
}

#[test]
fn made_and_renamed_tables_are_known() {
    let made = created_tables(
        "CREATE TABLE IF NOT EXISTS a (id int); CREATE OR REPLACE VIEW b AS SELECT 1; ALTER TABLE a RENAME TO c; ALTER TABLE c RENAME COLUMN x TO y;",
    );

    assert_eq!(made.into_iter().collect::<Vec<_>>(), ["a", "b", "c"]);
}

#[test]
fn a_view_is_made_and_dropped_like_a_table() {
    assert_eq!(
        uses("DROP MATERIALIZED VIEW a; CREATE OR REPLACE VIEW b AS SELECT id FROM c"),
        [
            ("a".to_string(), TableAction::DropsTable),
            ("b".to_string(), TableAction::CreatesTable),
            ("c".to_string(), TableAction::Reads),
        ]
    );
}

#[test]
fn a_function_in_a_lateral_join_is_no_table() {
    assert_eq!(
        uses("SELECT 1 FROM a CROSS JOIN LATERAL jsonb_array_elements(a.items) AS item"),
        [("a".to_string(), TableAction::Reads)]
    );
}

#[test]
fn a_computed_part_is_never_a_table() {
    let computed = format!("SELECT id FROM {COMPUTED} ORDER BY id");
    assert_eq!(uses(&computed), []);
    assert!(has_computed_table(&computed));

    for name in [format!("\"{COMPUTED}\""), format!("main.{COMPUTED}")] {
        assert!(has_computed_table(&format!("DELETE FROM {name}")), "{name}");
    }

    let value = format!("DELETE FROM a WHERE id = {COMPUTED}");
    assert_eq!(uses(&value), [("a".to_string(), TableAction::Deletes)]);
    assert!(!has_computed_table(&value));
}

#[test]
fn cte_delete_is_recognized_as_sql() {
    let sql = "WITH gone AS (DELETE FROM a RETURNING id) DELETE FROM b WHERE id = 1";
    assert!(looks_like_sql(sql));
    assert_eq!(
        uses(sql),
        [
            ("a".to_string(), TableAction::Deletes),
            ("b".to_string(), TableAction::Deletes),
        ]
    );
}

#[test]
fn additional_soft_delete_columns_are_recognized() {
    for column in ["trashed_at", "archived_at", "purged_at"] {
        let sql = format!("UPDATE a SET {column} = now() WHERE id = 1");
        assert_eq!(
            uses(&sql),
            [("a".to_string(), TableAction::SoftDeletes)],
            "{column}"
        );
    }

    assert_eq!(
        uses("UPDATE a SET trashed_at = NULL WHERE id = 1"),
        [("a".to_string(), TableAction::Writes)]
    );
}

#[test]
fn soft_delete_does_not_match_expressions_or_other_clauses() {
    assert_eq!(
        uses(
            "UPDATE a SET modified_at = CASE WHEN archived_at IS NOT NULL THEN now() ELSE modified_at END WHERE id = 1"
        ),
        [("a".to_string(), TableAction::Writes)]
    );
    assert_eq!(
        uses("UPDATE a SET x = 1 RETURNING archived_at AS ts"),
        [("a".to_string(), TableAction::Writes)]
    );
    assert_eq!(
        uses("UPDATE a SET x = 1 FROM b WHERE b.archived_at IS NULL"),
        [
            ("a".to_string(), TableAction::Writes),
            ("b".to_string(), TableAction::Reads),
        ]
    );
    assert_eq!(
        uses("UPDATE a SET x = 1; SELECT archived_at FROM b"),
        [
            ("a".to_string(), TableAction::Writes),
            ("b".to_string(), TableAction::Reads),
        ]
    );
}

#[test]
fn nested_clauses_do_not_end_update_assignments() {
    assert_eq!(
        uses(
            "UPDATE a SET x = (SELECT max(x) FROM b WHERE id = 1), deleted_at = now() WHERE id = 1"
        ),
        [
            ("a".to_string(), TableAction::SoftDeletes),
            ("b".to_string(), TableAction::Reads),
        ]
    );
    assert_eq!(
        uses("UPDATE a SET x = extract(epoch FROM now()), archived_at = now() WHERE id = 1"),
        [("a".to_string(), TableAction::SoftDeletes)]
    );
    assert_eq!(
        uses("UPDATE a SET x = (SELECT archived_at FROM b WHERE id = 1), archived_at = NULL"),
        [
            ("a".to_string(), TableAction::Writes),
            ("b".to_string(), TableAction::Reads),
        ]
    );
}

#[test]
fn a_literal_soft_delete_value_is_not_a_column_or_clause() {
    assert_eq!(
        uses("UPDATE a SET deleted_at = '2026-01-01' WHERE id = 1"),
        [("a".to_string(), TableAction::SoftDeletes)]
    );
    assert_eq!(
        uses("UPDATE a SET x = 'deleted_at = now() FROM b' WHERE id = 1"),
        [("a".to_string(), TableAction::Writes)]
    );
}
