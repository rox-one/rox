//! Deserializers that accept the argument shapes MCP clients commonly send
//! for a list: the list itself, one value, or (for strings) one
//! comma-separated string; null reads as empty. The advertised schema stays a plain array.
//!
//! The value is read as JSON first and then as the expected shape, so a bad
//! item still fails with the item's own error (an unknown variant names the
//! variants) rather than an untagged enum's "did not match any variant".
//!
//! Some models fill in every optional argument, with null, an empty string, a
//! zero or an all-zero ID for the ones they mean to leave out. Those read as
//! absent: refusing them would leave such a model with no way to run a
//! program, and so with no access to anything in Rox.

use agent_code_mode_core::{ExecutionId, Revision};
use serde::de::{DeserializeOwned, Error};
use serde::{Deserialize, Deserializer};
use serde_json::Value;

/// A list, or a single value as a list of one.
pub(super) fn one_or_many<'de, D, T>(deserializer: D) -> Result<Vec<T>, D::Error>
where
    D: Deserializer<'de>,
    T: DeserializeOwned,
{
    match Value::deserialize(deserializer)? {
        Value::Null => Ok(Vec::new()),
        Value::Array(values) => values
            .into_iter()
            .map(|value| T::deserialize(value).map_err(D::Error::custom))
            .collect(),
        value => Ok(vec![T::deserialize(value).map_err(D::Error::custom)?]),
    }
}

/// A list of strings, or one string split at commas, each trimmed, empty
/// pieces dropped.
pub(super) fn strings<'de, D>(deserializer: D) -> Result<Vec<String>, D::Error>
where
    D: Deserializer<'de>,
{
    match Value::deserialize(deserializer)? {
        Value::Null => Ok(Vec::new()),
        Value::String(value) => Ok(value
            .split(',')
            .map(str::trim)
            .filter(|piece| !piece.is_empty())
            .map(String::from)
            .collect()),
        value => Vec::<String>::deserialize(value).map_err(D::Error::custom),
    }
}

/// Optional text; blank reads as absent.
pub(super) fn text<'de, D>(deserializer: D) -> Result<Option<String>, D::Error>
where
    D: Deserializer<'de>,
{
    let text = Option::<String>::deserialize(deserializer)?;
    Ok(text.filter(|text| !text.trim().is_empty()))
}

/// An optional execution ID; a blank or all-zero one reads as absent.
pub(super) fn execution_id<'de, D>(deserializer: D) -> Result<Option<ExecutionId>, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Value::deserialize(deserializer)?;
    if value.is_null() || value.as_str().is_some_and(|id| id.trim().is_empty()) {
        return Ok(None);
    }
    let id = ExecutionId::deserialize(value).map_err(D::Error::custom)?;
    Ok(Some(id).filter(|id| !id.as_uuid().is_nil()))
}

/// A deadline; null and zero read as the default.
pub(super) fn timeout_ms<'de, D>(deserializer: D) -> Result<u64, D::Error>
where
    D: Deserializer<'de>,
{
    let timeout = Option::<u64>::deserialize(deserializer)?;
    Ok(timeout
        .filter(|timeout| *timeout > 0)
        .unwrap_or_else(super::default_timeout))
}

/// An optional revision. One that names no execution (its ID is missing,
/// blank or all-zero) or changes nothing (no edit has any `old_text`)
/// could never run, so it reads as absent.
pub(super) fn revision<'de, D>(deserializer: D) -> Result<Option<Revision>, D::Error>
where
    D: Deserializer<'de>,
{
    let value = Value::deserialize(deserializer)?;
    if value.is_null() || is_placeholder(&value) {
        return Ok(None);
    }
    Revision::deserialize(value)
        .map(Some)
        .map_err(D::Error::custom)
}

/// Whether a revision object only fills the argument in.
fn is_placeholder(value: &Value) -> bool {
    let Some(revision) = value.as_object() else {
        return value.as_str().is_some_and(|text| text.trim().is_empty());
    };
    // A mistyped ID names an execution: it fails with its own error, so its
    // edits are never dropped unsaid.
    let names_execution = match revision.get("execution_id") {
        None | Some(Value::Null) => false,
        Some(Value::String(id)) if id.trim().is_empty() => false,
        Some(id) => !ExecutionId::deserialize(id).is_ok_and(|id| id.as_uuid().is_nil()),
    };
    let changes_text = match revision.get("edits") {
        None | Some(Value::Null) => false,
        Some(Value::Array(edits)) => edits
            .iter()
            .any(|edit| edit.get("old_text").and_then(Value::as_str) != Some("")),
        // Not a list: its own error says what is wrong.
        Some(_) => true,
    };
    !names_execution || !changes_text
}
