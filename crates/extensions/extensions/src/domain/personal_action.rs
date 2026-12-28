//! Version-one personal action recipes.
//!
//! A pure, bounded JSON transformation. Nothing in this module registers a tool,
//! opens a draft, grants a capability or calls a host operation.

use std::collections::BTreeSet;
use std::io::{self, Write};

use serde::Deserialize;
use serde_json::{Map, Value};

const MAX_RECIPE_BYTES: usize = 8 * 1024;
const MAX_INPUT_BYTES: usize = 16 * 1024;
const MAX_OUTPUT_BYTES: usize = 16 * 1024;
const MAX_DEPTH: usize = 16;
const MAX_FIELDS: usize = 16;
const MAX_PATH_SEGMENTS: usize = 16;
const MAX_KEY_BYTES: usize = 128;
const MAX_STEPS: usize = 128;

/// A refusal from the recipe validator or evaluator. Error messages deliberately
/// omit the recipe, keys, input values and output.
#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum PersonalActionError {
    /// The recipe JSON is too large to parse.
    #[error("recipe exceeds the byte limit")]
    RecipeTooLarge,
    /// The recipe is not a supported, closed version-one definition.
    #[error("invalid or unsupported action recipe")]
    InvalidRecipe,
    /// The recipe has too many fields, operations or path segments.
    #[error("recipe exceeds the operation limit")]
    RecipeLimit,
    /// The name of an output field is not valid.
    #[error("invalid output field name")]
    InvalidName,
    /// Two output fields have the same name.
    #[error("duplicate output field name")]
    DuplicateName,
    /// The arguments are too large to parse.
    #[error("input exceeds the byte limit")]
    InputTooLarge,
    /// The arguments are not valid JSON.
    #[error("invalid input JSON")]
    InvalidInput,
    /// The arguments are nested too deeply.
    #[error("input exceeds the nesting limit")]
    InputTooDeep,
    /// A source path does not resolve in the arguments.
    #[error("input path not found or has the wrong container type")]
    InvalidPath,
    /// A text template referenced an input value that is not a string.
    #[error("text template requires string inputs")]
    NonStringText,
    /// The result is too large.
    #[error("output exceeds the byte limit")]
    OutputTooLarge,
    /// The result is nested too deeply.
    #[error("output exceeds the nesting limit")]
    OutputTooDeep,
}

#[derive(Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
enum Version {
    V1,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Recipe {
    version: Version,
    fields: Vec<Field>,
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Field {
    name: String,
    value: Expression,
}

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case", deny_unknown_fields)]
enum Expression {
    Copy { path: Vec<PathSegment> },
    Text { parts: Vec<TextPart> },
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
enum TextPart {
    Literal { text: String },
    Input { path: Vec<PathSegment> },
}

#[derive(Deserialize)]
#[serde(untagged)]
enum PathSegment {
    Key(String),
    Index(usize),
}

/// Validate a serialized recipe before it is saved or offered to an evaluator.
///
/// # Errors
/// Returns a static refusal for any invalid or over-limit recipe.
pub fn validate_recipe(recipe_json: &str) -> Result<(), PersonalActionError> {
    parse_recipe(recipe_json).map(|_| ())
}

/// Execute a version-one recipe over caller-supplied JSON. Validation precedes
/// execution and a refusal returns no partial result. Only input field selection
/// and text concatenation are supported; there is no ambient or host access.
///
/// # Errors
/// Returns a static refusal on malformed input, missing paths or exceeded limits.
pub fn evaluate(recipe_json: &str, input_json: &str) -> Result<Value, PersonalActionError> {
    let recipe = parse_recipe(recipe_json)?;
    if input_json.len() > MAX_INPUT_BYTES {
        return Err(PersonalActionError::InputTooLarge);
    }
    let input: Value =
        serde_json::from_str(input_json).map_err(|_| PersonalActionError::InvalidInput)?;
    if !within_depth(&input, 0) {
        return Err(PersonalActionError::InputTooDeep);
    }

    let mut output = Map::new();
    for field in recipe.fields {
        let value = match field.value {
            Expression::Copy { path } => resolve(&input, &path)?.clone(),
            Expression::Text { parts } => Value::String(render_text(&input, parts)?),
        };
        output.insert(field.name, value);
        // Check the whole serialized object (including escaping, keys and
        // punctuation) before allowing the next field to allocate a copy.
        check_output(&output)?;
    }
    let result = Value::Object(output);
    if !within_depth(&result, 0) {
        return Err(PersonalActionError::OutputTooDeep);
    }
    Ok(result)
}

fn parse_recipe(recipe_json: &str) -> Result<Recipe, PersonalActionError> {
    if recipe_json.len() > MAX_RECIPE_BYTES {
        return Err(PersonalActionError::RecipeTooLarge);
    }
    let recipe: Recipe =
        serde_json::from_str(recipe_json).map_err(|_| PersonalActionError::InvalidRecipe)?;
    match recipe.version {
        Version::V1 => {}
    }
    if recipe.fields.is_empty() || recipe.fields.len() > MAX_FIELDS {
        return Err(PersonalActionError::RecipeLimit);
    }

    let mut names = BTreeSet::new();
    let mut steps = 0;
    for field in &recipe.fields {
        if !valid_output_name(&field.name) {
            return Err(PersonalActionError::InvalidName);
        }
        if !names.insert(field.name.clone()) {
            return Err(PersonalActionError::DuplicateName);
        }
        add_steps(&mut steps, 1)?;
        match &field.value {
            Expression::Copy { path } => validate_path(path, &mut steps)?,
            Expression::Text { parts } => {
                if parts.is_empty() {
                    return Err(PersonalActionError::InvalidRecipe);
                }
                for part in parts {
                    add_steps(&mut steps, 1)?;
                    if let TextPart::Input { path } = part {
                        validate_path(path, &mut steps)?;
                    }
                }
            }
        }
    }
    Ok(recipe)
}

fn valid_output_name(name: &str) -> bool {
    !name.is_empty()
        && name.len() <= MAX_KEY_BYTES
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'_' | b'-'))
        && !matches!(name, "__proto__" | "constructor" | "prototype")
}

fn add_steps(steps: &mut usize, count: usize) -> Result<(), PersonalActionError> {
    *steps = steps
        .checked_add(count)
        .filter(|value| *value <= MAX_STEPS)
        .ok_or(PersonalActionError::RecipeLimit)?;
    Ok(())
}

fn validate_path(path: &[PathSegment], steps: &mut usize) -> Result<(), PersonalActionError> {
    if path.len() > MAX_PATH_SEGMENTS
        || path
            .iter()
            .any(|segment| matches!(segment, PathSegment::Key(key) if key.len() > MAX_KEY_BYTES))
    {
        return Err(PersonalActionError::RecipeLimit);
    }
    add_steps(steps, path.len())
}

fn within_depth(value: &Value, depth: usize) -> bool {
    if depth > MAX_DEPTH {
        return false;
    }
    match value {
        Value::Array(values) => values.iter().all(|value| within_depth(value, depth + 1)),
        Value::Object(values) => values.values().all(|value| within_depth(value, depth + 1)),
        _ => true,
    }
}

fn resolve<'a>(input: &'a Value, path: &[PathSegment]) -> Result<&'a Value, PersonalActionError> {
    let mut source = input;
    for segment in path {
        source = match segment {
            PathSegment::Key(key) => source.as_object().and_then(|object| object.get(key)),
            PathSegment::Index(index) => source.as_array().and_then(|array| array.get(*index)),
        }
        .ok_or(PersonalActionError::InvalidPath)?;
    }
    Ok(source)
}

fn render_text(input: &Value, parts: Vec<TextPart>) -> Result<String, PersonalActionError> {
    let mut result = String::new();
    for part in &parts {
        let text = match part {
            TextPart::Literal { text } => text.as_str(),
            TextPart::Input { path } => resolve(input, path)?
                .as_str()
                .ok_or(PersonalActionError::NonStringText)?,
        };
        if text.len() > MAX_OUTPUT_BYTES - result.len() {
            return Err(PersonalActionError::OutputTooLarge);
        }
        result.push_str(text);
    }
    Ok(result)
}

// Count bytes with a bounded writer rather than allocating a second copy of
// the result. Serialization fails as soon as the byte limit is exceeded.
struct OutputBudget(usize);

impl Write for OutputBudget {
    fn write(&mut self, data: &[u8]) -> io::Result<usize> {
        self.0 = self
            .0
            .checked_sub(data.len())
            .ok_or_else(|| io::Error::other("output budget exceeded"))?;
        Ok(data.len())
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

fn check_output(output: &Map<String, Value>) -> Result<(), PersonalActionError> {
    serde_json::to_writer(OutputBudget(MAX_OUTPUT_BYTES), output)
        .map_err(|_| PersonalActionError::OutputTooLarge)
}

#[cfg(test)]
mod test {
    use serde_json::json;

    use super::*;

    fn copy(name: &str, path: Value) -> Value {
        json!({"name": name, "value": {"op": "copy", "path": path}})
    }

    fn recipe(fields: Vec<Value>) -> String {
        json!({"version": "v1", "fields": fields}).to_string()
    }

    #[test]
    fn selects_renames_and_templates_argument_values() {
        let recipe = recipe(vec![
            copy("customer_id", json!(["customer", "id"])),
            copy("first", json!(["items", 0])),
            json!({"name": "summary", "value": {"op": "text", "parts": [
                {"kind": "literal", "text": "Customer: "},
                {"kind": "input", "path": ["customer", "name"]}
            ]}}),
        ]);
        let input =
            r#"{"customer":{"id":17,"name":"Иван"},"items":["example"],"other":"not selected"}"#;
        assert_eq!(
            evaluate(&recipe, input).unwrap(),
            json!({"customer_id": 17, "first": "example", "summary": "Customer: Иван"})
        );
    }

    #[test]
    fn paths_distinguish_objects_arrays_null_and_absent_values() {
        let input = r#"{"0":null,"array":["first"]}"#;
        assert_eq!(
            evaluate(&recipe(vec![copy("n", json!(["0"]))]), input).unwrap(),
            json!({"n": null})
        );
        assert_eq!(
            evaluate(&recipe(vec![copy("n", json!([0]))]), input),
            Err(PersonalActionError::InvalidPath)
        );
        assert_eq!(
            evaluate(&recipe(vec![copy("n", json!(["array", "0"]))]), input),
            Err(PersonalActionError::InvalidPath)
        );
        assert_eq!(
            evaluate(&recipe(vec![copy("n", json!(["missing"]))]), input),
            Err(PersonalActionError::InvalidPath)
        );
    }

    #[test]
    fn rejects_unknown_version_operation_and_fields() {
        for invalid in [
            r#"{"version":"v2","fields":[]}"#,
            r#"{"version":"v1","fields":[],"network":true}"#,
            r#"{"version":"v1","fields":[{"name":"x","value":{"op":"http","url":"https://example.test"}}]}"#,
            r#"{"version":"v1","fields":[{"name":"x","value":{"op":"copy","path":[],"handler":"run"}}]}"#,
            r#"{"version":"v1","fields":[{"name":"x","value":{"op":"text","parts":[{"kind":"input","path":[],"default":"x"}]}}]}"#,
        ] {
            assert_eq!(
                validate_recipe(invalid),
                Err(PersonalActionError::InvalidRecipe)
            );
        }
    }

    #[test]
    fn rejects_invalid_names_and_duplicates() {
        for name in ["", "with spaces", "__proto__", "constructor", "prototype"] {
            assert_eq!(
                validate_recipe(&recipe(vec![copy(name, json!([]))])),
                Err(PersonalActionError::InvalidName)
            );
        }
        assert_eq!(
            validate_recipe(&recipe(vec![
                copy("name", json!([])),
                copy("name", json!([]))
            ])),
            Err(PersonalActionError::DuplicateName)
        );
    }

    #[test]
    fn validates_limits_before_running() {
        assert_eq!(
            validate_recipe(&" ".repeat(MAX_RECIPE_BYTES + 1)),
            Err(PersonalActionError::RecipeTooLarge)
        );
        assert_eq!(
            validate_recipe(&recipe(Vec::new())),
            Err(PersonalActionError::RecipeLimit)
        );
        assert_eq!(
            validate_recipe(&recipe(
                (0..=MAX_FIELDS)
                    .map(|i| copy(&format!("f{i}"), json!([])))
                    .collect()
            )),
            Err(PersonalActionError::RecipeLimit)
        );
        assert_eq!(
            validate_recipe(&recipe(vec![copy(
                "x",
                json!(vec!["a"; MAX_PATH_SEGMENTS + 1])
            )])),
            Err(PersonalActionError::RecipeLimit)
        );
        assert_eq!(
            validate_recipe(&recipe(
                (0..MAX_FIELDS)
                    .map(|i| copy(&format!("f{i}"), json!(vec!["a"; MAX_PATH_SEGMENTS])))
                    .collect()
            )),
            Err(PersonalActionError::RecipeLimit)
        );
        let valid = recipe(vec![copy("x", json!([]))]);
        assert_eq!(
            evaluate(&valid, &" ".repeat(MAX_INPUT_BYTES + 1)),
            Err(PersonalActionError::InputTooLarge)
        );
        assert_eq!(
            evaluate(&valid, "[invalid"),
            Err(PersonalActionError::InvalidInput)
        );
        let deep = format!(
            "{}0{}",
            "[".repeat(MAX_DEPTH + 1),
            "]".repeat(MAX_DEPTH + 1)
        );
        assert_eq!(
            evaluate(&valid, &deep),
            Err(PersonalActionError::InputTooDeep)
        );
        let input_at_limit = format!("{}0{}", "[".repeat(MAX_DEPTH), "]".repeat(MAX_DEPTH));
        assert_eq!(
            evaluate(&valid, &input_at_limit),
            Err(PersonalActionError::OutputTooDeep)
        );
    }

    #[test]
    fn bounds_serialized_output_including_json_escape_expansion() {
        let input = json!({"blob": "a".repeat(MAX_OUTPUT_BYTES / 2)}).to_string();
        let twice = recipe(vec![
            copy("one", json!(["blob"])),
            copy("two", json!(["blob"])),
        ]);
        assert_eq!(
            evaluate(&twice, &input),
            Err(PersonalActionError::OutputTooLarge)
        );

        let input = json!({"blob": "\n".repeat(MAX_OUTPUT_BYTES / 4)}).to_string();
        let text = recipe(vec![
            json!({"name": "text", "value": {"op": "text", "parts": [
                {"kind": "input", "path": ["blob"]},
                {"kind": "input", "path": ["blob"]}
            ]}}),
        ]);
        assert_eq!(
            evaluate(&text, &input),
            Err(PersonalActionError::OutputTooLarge)
        );
        let input = json!({"blob": "a".repeat(MAX_OUTPUT_BYTES / 2 + 1)}).to_string();
        assert_eq!(
            evaluate(&text, &input),
            Err(PersonalActionError::OutputTooLarge)
        );
    }

    #[test]
    fn text_errors_are_static_and_no_partial_output_is_returned() {
        let recipe = recipe(vec![
            copy("ok", json!(["secret"])),
            json!({"name": "text", "value": {"op": "text", "parts": [
                {"kind": "input", "path": ["secret"]}
            ]}}),
        ]);
        let error =
            evaluate(&recipe, r#"{"secret":{"private":"must not be repeated"}}"#).unwrap_err();
        assert_eq!(error, PersonalActionError::NonStringText);
        assert_eq!(error.to_string(), "text template requires string inputs");
    }
}
