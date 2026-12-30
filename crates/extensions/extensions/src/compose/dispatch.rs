//! The one dispatcher of package `agentTool` contributions.
//!
//! The composing service declares every `agentTool` of the catalog ([`tool_entries`]) and attaches a handler to
//! the ones this build can run. A tool is offered to the agent only when it has a handler and its key
//! (`<package>/<tool>`) is on the service's allow list, so tools go live in waves. A declared tool without a
//! handler is never listed; health reports it as `handler_missing`.

use std::collections::{BTreeMap, BTreeSet};
use std::sync::Arc;
use std::time::Duration;

use extension_manifest::ExtensionManifest;
use jsonschema::error::{TypeKind, ValidationErrorKind};
use jsonschema::{JsonType, ValidationError, Validator};
use rox_user_id::user_id::RoxUserIdStr;
use uuid::Uuid;

use crate::domain::models::{self, ErrorCode, PartId};
use crate::inbound::agent_tools::package_tools::package_tool_name;
use crate::inbound::agent_tools::ports::{
    DeclaredAgentTool, ManagementError, PackageToolRegistration, PackageToolResult, ToolHint,
};

/// Host default upper bound of a tool result in bytes.
pub const DEFAULT_MAX_RESULT_BYTES: usize = 16 * 1024;

/// Longest a handler may run before the call fails with `host_unavailable`.
pub const HANDLER_TIMEOUT: Duration = Duration::from_secs(30);

/// Maximum number of schema validation errors reported in a single refusal.
const MAX_VALIDATION_ERRORS: usize = 3;

/// Maximum number of primitive enum options listed inline in a refusal.
const MAX_INLINE_ENUM_OPTIONS: usize = 8;

/// Maximum byte length of a schema string literal echoed in a refusal.
const MAX_INLINE_SCHEMA_STRING_LEN: usize = 64;

/// One handler call. Identity comes from the host, never from `input`.
#[derive(Clone, Copy, Debug)]
pub struct HandlerCall<'a> {
    /// The acting user.
    pub user_id: &'a RoxUserIdStr<'static>,
    /// Profile of the install.
    pub profile_id: Uuid,
    /// Install the tool belongs to.
    pub install_id: Uuid,
    /// Agent session, when known.
    pub session_id: Option<Uuid>,
    /// Call id; a handler must be safe to repeat for it.
    pub call_id: Uuid,
    /// Arguments, already checked against the input schema.
    pub input: &'a serde_json::Value,
}

/// The server code of one `agentTool`.
#[async_trait::async_trait]
pub trait PackageToolHandler: Send + Sync + 'static {
    /// Run the tool. An error is a closed code the model reads.
    async fn call(&self, call: HandlerCall<'_>) -> Result<PackageToolResult, ErrorCode>;
}

/// One declared `agentTool`, with its handler when this build has one.
#[derive(Clone)]
pub struct ToolEntry {
    /// Package id.
    pub package_id: String,
    /// Exact immutable catalog release. Synthetic tools have no manifest.
    pub release_version: Option<String>,
    /// Contribution id, the tool's local name.
    pub contribution_id: String,
    /// Part that enables the tool; `None` means on while the package is on.
    pub part: Option<String>,
    /// English text for the model.
    pub description: String,
    /// JSON Schema of the arguments.
    pub input_schema: serde_json::Value,
    /// Effect class from the manifest.
    pub hint: ToolHint,
    /// Sent with every request instead of through tool search.
    pub always_listed: bool,
    /// Capabilities checked before every call.
    pub requires: Vec<String>,
    /// Upper bound of `data` in bytes.
    pub max_result_bytes: usize,
    /// How long the handler may run: the manifest's `limits.timeoutMs`, at
    /// most [`HANDLER_TIMEOUT`].
    pub timeout: Duration,
    /// Server code, when this build has it.
    pub handler: Option<Arc<dyn PackageToolHandler>>,
}

impl ToolEntry {
    /// The manifest documentation, without implying a handler or grant exists.
    #[must_use]
    pub fn declaration(&self) -> DeclaredAgentTool {
        DeclaredAgentTool {
            contribution_id: self.contribution_id.clone(),
            model_name: package_tool_name(&self.package_id, &self.contribution_id),
            part: self.part.clone(),
            description: self.description.clone(),
            input_schema: self.input_schema.clone(),
            hint: self.hint,
            requires: self.requires.clone(),
            always_listed: self.always_listed,
        }
    }

    /// `<package>/<tool>`, the key of the allow list.
    #[must_use]
    pub fn key(&self) -> String {
        format!("{}/{}", self.package_id, self.contribution_id)
    }
}

impl PartialEq for ToolEntry {
    fn eq(&self, other: &Self) -> bool {
        self.package_id == other.package_id
            && self.release_version == other.release_version
            && self.contribution_id == other.contribution_id
            && self.part == other.part
            && self.description == other.description
            && self.input_schema == other.input_schema
            && self.hint == other.hint
            && self.always_listed == other.always_listed
            && self.requires == other.requires
            && self.max_result_bytes == other.max_result_bytes
            && match (&self.handler, &other.handler) {
                (None, None) => true,
                (Some(a), Some(b)) => Arc::ptr_eq(a, b),
                _ => false,
            }
    }
}

impl Eq for ToolEntry {}

impl std::fmt::Debug for ToolEntry {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ToolEntry")
            .field("key", &self.key())
            .field("has_handler", &self.handler.is_some())
            .finish_non_exhaustive()
    }
}

/// Every `agentTool` of `manifest`, without handlers.
#[must_use]
pub fn tool_entries(manifest: &ExtensionManifest) -> Vec<ToolEntry> {
    manifest
        .contributions
        .iter()
        .filter_map(|contribution| {
            let tool = contribution.as_agent_tool()?;
            Some(ToolEntry {
                package_id: manifest.id.as_str().to_owned(),
                release_version: Some(manifest.version.to_string()),
                contribution_id: tool.id.as_str().to_owned(),
                part: contribution.part().map(|part| part.as_str().to_owned()),
                description: tool.description.to_owned(),
                input_schema: serde_json::Value::Object(tool.input_schema.clone()),
                hint: match tool.hint {
                    extension_manifest::ToolHint::Readonly => ToolHint::Readonly,
                    extension_manifest::ToolHint::Write => ToolHint::Write,
                    extension_manifest::ToolHint::Destructive => ToolHint::Destructive,
                },
                always_listed: tool.always_listed,
                requires: tool
                    .requires
                    .iter()
                    .map(|capability| capability.as_str().to_owned())
                    .collect(),
                max_result_bytes: tool
                    .limits
                    .and_then(|limits| limits.max_result_bytes)
                    .map_or(DEFAULT_MAX_RESULT_BYTES, |bytes| {
                        usize::try_from(bytes)
                            .unwrap_or(DEFAULT_MAX_RESULT_BYTES)
                            .min(DEFAULT_MAX_RESULT_BYTES)
                    }),
                timeout: tool
                    .limits
                    .and_then(|limits| limits.timeout_ms)
                    .map_or(HANDLER_TIMEOUT, |ms| {
                        Duration::from_millis(u64::from(ms)).min(HANDLER_TIMEOUT)
                    }),
                handler: None,
            })
        })
        .collect()
}

/// Per-package tool counts for health.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ToolCounts {
    /// Tools offered to the agent.
    pub live: u32,
    /// Declared tools without a handler, or not yet on the allow list.
    pub missing: u32,
}

/// Declared tools, their handlers and the allow list.
#[derive(Default)]
pub struct ToolDispatcher {
    entries: BTreeMap<(String, String), ToolEntry>,
    validators: BTreeMap<(String, String), Validator>,
    allowed: BTreeSet<String>,
    timeout: Option<Duration>,
}

impl std::fmt::Debug for ToolDispatcher {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ToolDispatcher")
            .field("entries", &self.entries)
            .field("validators", &self.validators.len())
            .field("allowed", &self.allowed)
            .field("timeout", &self.timeout)
            .finish()
    }
}

impl ToolDispatcher {
    /// Over `entries`; a later entry with the same key replaces an earlier one. `allowed` holds
    /// `<package>/<tool>` keys.
    #[must_use]
    pub fn new(
        entries: impl IntoIterator<Item = ToolEntry>,
        allowed: impl IntoIterator<Item = String>,
    ) -> Self {
        let entries: BTreeMap<(String, String), ToolEntry> = entries
            .into_iter()
            .map(|entry| {
                (
                    (entry.package_id.clone(), entry.contribution_id.clone()),
                    entry,
                )
            })
            .collect();

        let validators = entries
            .iter()
            .filter_map(|(key, entry)| {
                jsonschema::validator_for(&entry.input_schema)
                    .ok()
                    .map(|validator| (key.clone(), validator))
            })
            .collect();

        Self {
            entries,
            validators,
            allowed: allowed.into_iter().collect(),
            timeout: None,
        }
    }

    /// Attach `handler` to a declared tool. Returns `false` when no such tool is declared.
    pub fn attach(
        &mut self,
        package_id: &str,
        contribution_id: &str,
        handler: Arc<dyn PackageToolHandler>,
    ) -> bool {
        match self
            .entries
            .get_mut(&(package_id.to_owned(), contribution_id.to_owned()))
        {
            Some(entry) => {
                entry.handler = Some(handler);
                true
            }
            None => false,
        }
    }

    /// Override [`HANDLER_TIMEOUT`].
    #[must_use]
    pub fn with_timeout(mut self, timeout: Duration) -> Self {
        self.timeout = Some(timeout);
        self
    }

    fn live(&self, entry: &ToolEntry) -> bool {
        entry.handler.is_some() && self.allowed.contains(&entry.key())
    }

    fn of_package<'a>(&'a self, package_id: &'a str) -> impl Iterator<Item = &'a ToolEntry> + 'a {
        self.entries
            .range((package_id.to_owned(), String::new())..)
            .take_while(move |((package, _), _)| package == package_id)
            .map(|(_, entry)| entry)
    }

    /// Live and missing tool counts of `package_id`.
    #[must_use]
    pub fn counts(&self, package_id: &str) -> ToolCounts {
        let mut counts = ToolCounts::default();
        for entry in self.of_package(package_id) {
            if self.live(entry) {
                counts.live += 1;
            } else {
                counts.missing += 1;
            }
        }
        counts
    }

    /// The live tools of one enabled install for `user_id`. A tool of a disabled part is absent.
    #[must_use]
    pub fn registrations(
        &self,
        user_id: &RoxUserIdStr<'static>,
        install: &models::Install,
    ) -> Vec<PackageToolRegistration> {
        if !install.enabled || install.removed_at.is_some() {
            return Vec::new();
        }
        self.of_package(install.package_id.as_str())
            .filter(|entry| self.live(entry))
            .filter(|entry| {
                entry.part.as_deref().is_none_or(|part| {
                    PartId::parse(part).is_ok_and(|part| install.part_enabled(&part))
                })
            })
            .map(|entry| PackageToolRegistration {
                user_id: user_id.clone(),
                profile_id: install.profile_id.0,
                install_id: install.id.0,
                package_id: entry.package_id.clone(),
                version: install.active_version.as_str().to_owned(),
                contribution_id: entry.contribution_id.clone(),
                generation: i64::try_from(install.generation).unwrap_or(i64::MAX),
                authority_epoch: i64::try_from(install.authority_epoch).unwrap_or(i64::MAX),
                description: entry.description.clone(),
                input_schema: entry.input_schema.clone(),
                hint: entry.hint,
                always_listed: entry.always_listed,
                requires: entry.requires.clone(),
                max_result_bytes: entry.max_result_bytes,
            })
            .collect()
    }

    /// Check `input` against the declared schema of `registration`. A failure names the JSON pointer of the
    /// first failing field (redacting dynamic keys) and describes schema constraints without echoing caller values.
    ///
    /// # Errors
    /// `invalid_input` when the input does not match; `handler_missing` when the tool is not live or its
    /// schema cannot be compiled.
    pub fn validate(
        &self,
        registration: &PackageToolRegistration,
        input: &serde_json::Value,
    ) -> Result<(), ManagementError> {
        let key = (
            registration.package_id.clone(),
            registration.contribution_id.clone(),
        );
        self.entry_by_key(&key)?;

        let validator = self.validators.get(&key).ok_or_else(|| {
            ManagementError::new(
                ErrorCode::HandlerMissing,
                "This extension tool declares an unusable input schema.",
            )
        })?;

        let errors: Vec<_> = validator
            .iter_errors(input)
            .take(MAX_VALIDATION_ERRORS)
            .collect();

        if let Some(first) = errors.first() {
            let details: Vec<String> = errors.iter().map(format_validation_error).collect();
            let joined = details.join("; ");
            let mut refusal = ManagementError::new(
                ErrorCode::InvalidInput,
                format!("Invalid input: {joined}. Fix the arguments and call again."),
            );
            refusal.pointer = Some(safe_instance_path(first));
            return Err(refusal);
        }

        Ok(())
    }

    /// One conservative pre-execution repair for a reviewed read-only descriptor.
    /// No handler runs here and a changed/stale schema fails closed.
    pub(crate) fn repair_input(
        &self,
        registration: &PackageToolRegistration,
        input: &serde_json::Value,
    ) -> Option<serde_json::Value> {
        let entry = self.entry(registration).ok()?;
        if entry.hint != ToolHint::Readonly
            || entry.release_version.as_deref() != Some(registration.version.as_str())
            || entry.input_schema != registration.input_schema
            || entry.requires != registration.requires
        {
            return None;
        }
        let key = (
            registration.package_id.clone(),
            registration.contribution_id.clone(),
        );
        let validator = self.validators.get(&key)?;
        if validator.is_valid(input) {
            return None;
        }
        let candidate =
            crate::inbound::agent_tools::package_tools::canonical_read_filter(registration, input)?;
        validator.is_valid(&candidate).then_some(candidate)
    }

    fn entry(&self, registration: &PackageToolRegistration) -> Result<&ToolEntry, ManagementError> {
        let key = (
            registration.package_id.clone(),
            registration.contribution_id.clone(),
        );
        self.entry_by_key(&key)
    }

    fn entry_by_key(&self, key: &(String, String)) -> Result<&ToolEntry, ManagementError> {
        self.entries
            .get(key)
            .filter(|entry| self.live(entry))
            .ok_or_else(|| {
                ManagementError::new(
                    ErrorCode::HandlerMissing,
                    "This extension tool has no server handler in this build.",
                )
            })
    }

    /// Run the handler of `registration`, bounded by the handler timeout.
    ///
    /// # Errors
    /// `handler_missing` for a tool that is not live, `host_unavailable` on timeout, or the handler's code.
    pub async fn run(
        &self,
        registration: &PackageToolRegistration,
        call: HandlerCall<'_>,
    ) -> Result<PackageToolResult, ManagementError> {
        let entry = self.entry(registration)?;
        let handler = entry
            .handler
            .clone()
            .ok_or_else(|| ManagementError::new(ErrorCode::HandlerMissing, "No handler."))?;
        match tokio::time::timeout(self.timeout.unwrap_or(entry.timeout), handler.call(call)).await
        {
            Ok(Ok(result)) => Ok(result),
            Ok(Err(code)) => Err(ManagementError::new(
                code,
                "The extension tool failed. Tell the user; do not retry it unchanged.",
            )),
            Err(_) => Err(ManagementError::new(
                ErrorCode::HostUnavailable,
                "The extension tool took too long and was stopped. Try again later.",
            )),
        }
    }
}

/// Describe one validation error without echoing values or dynamic property names.
fn format_validation_error(error: &ValidationError<'_>) -> String {
    let reason = describe_error_kind(error.kind());
    let path = safe_instance_path(error);

    if path.is_empty() {
        reason
    } else {
        format!("at {path}: {reason}")
    }
}

/// Project an instance pointer onto the schema's evaluation path. Literal property
/// names are shown only when explicitly declared at that position; dynamic keys
/// (including numeric keys) are replaced with `<redacted>`. Array indices remain
/// useful. If the schema traversal cannot be aligned, redact the remaining path.
/// Use the same projection in the structured pointer and the human-readable refusal.
fn safe_instance_path(error: &ValidationError<'_>) -> String {
    redact_instance_path(
        error.instance_path().as_str(),
        error.evaluation_path().as_str(),
    )
}

fn redact_instance_path(instance_path: &str, evaluation_path: &str) -> String {
    // Split already escaped JSON pointers, preserving empty property names and
    // avoiding interpreting a numeric object key as an array index.
    let mut schema = evaluation_path
        .strip_prefix('/')
        .into_iter()
        .flat_map(|path| path.split('/'))
        .peekable();
    let mut aligned = true;
    let mut result = String::new();
    for segment in instance_path
        .strip_prefix('/')
        .into_iter()
        .flat_map(|path| path.split('/'))
    {
        let visible = if aligned {
            loop {
                match schema.next() {
                    Some("properties") => {
                        let name = schema.next().filter(|name| *name == segment);
                        aligned = name.is_some();
                        break name;
                    }
                    Some("patternProperties") => {
                        // The next schema segment is a regex, not a property name.
                        schema.next();
                        break None;
                    }
                    Some("additionalProperties" | "unevaluatedProperties") => break None,
                    Some("items") => {
                        // An older draft may use a tuple (items/<index>).
                        if schema.peek().is_some_and(|part| is_array_index(part)) {
                            aligned = schema.next() == Some(segment);
                        }
                        aligned &= is_array_index(segment);
                        break aligned.then_some(segment);
                    }
                    Some("prefixItems") => {
                        aligned = schema.next() == Some(segment) && is_array_index(segment);
                        break aligned.then_some(segment);
                    }
                    Some("additionalItems" | "unevaluatedItems" | "contains") => {
                        aligned = is_array_index(segment);
                        break aligned.then_some(segment);
                    }
                    Some("allOf" | "anyOf" | "oneOf" | "dependentSchemas" | "dependencies") => {
                        // These select a subschema of the same instance.
                        if schema.next().is_none() {
                            aligned = false;
                            break None;
                        }
                    }
                    Some(
                        "if" | "then" | "else" | "not" | "$ref" | "$dynamicRef" | "$recursiveRef",
                    ) => {}
                    _ => {
                        // Unknown or terminal keyword encountered too early.
                        aligned = false;
                        break None;
                    }
                }
            }
        } else {
            None
        };
        result.push('/');
        result.push_str(visible.unwrap_or("<redacted>"));
    }
    result
}

fn is_array_index(segment: &str) -> bool {
    !segment.is_empty()
        && (segment == "0" || !segment.starts_with('0'))
        && segment.bytes().all(|byte| byte.is_ascii_digit())
}

fn describe_error_kind(kind: &ValidationErrorKind) -> String {
    match kind {
        ValidationErrorKind::Required { property } => match property.as_str() {
            Some(name) => format!("missing required property '{name}'"),
            None => "missing a required property".to_owned(),
        },
        ValidationErrorKind::Type { kind: type_kind } => match type_kind {
            TypeKind::Single(expected) => format!("expected {expected}"),
            TypeKind::Multiple(expected) => {
                let names: Vec<&str> = expected.iter().map(JsonType::as_str).collect();
                if names.is_empty() {
                    "unexpected type".to_owned()
                } else {
                    let joined = names.join(", ");
                    format!("expected one of {joined}")
                }
            }
        },
        ValidationErrorKind::AdditionalProperties { .. }
        | ValidationErrorKind::UnevaluatedProperties { .. } => {
            "unexpected property (remove fields not in the input schema)".to_owned()
        }
        ValidationErrorKind::Enum { options } => format_enum_options(options),
        ValidationErrorKind::Constant { expected_value } => {
            match format_schema_primitive(expected_value) {
                Some(literal) => format!("must equal {literal}"),
                None => "must match the expected constant".to_owned(),
            }
        }
        ValidationErrorKind::Minimum { limit } => format!("must be >= {limit}"),
        ValidationErrorKind::Maximum { limit } => format!("must be <= {limit}"),
        ValidationErrorKind::ExclusiveMinimum { limit } => format!("must be > {limit}"),
        ValidationErrorKind::ExclusiveMaximum { limit } => format!("must be < {limit}"),
        ValidationErrorKind::MinLength { limit } => format!("length must be at least {limit}"),
        ValidationErrorKind::MaxLength { limit } => format!("length must be at most {limit}"),
        ValidationErrorKind::MinItems { limit } => format!("must contain at least {limit} items"),
        ValidationErrorKind::MaxItems { limit } => format!("must contain at most {limit} items"),
        ValidationErrorKind::AdditionalItems { limit } => {
            format!("must contain at most {limit} items")
        }
        ValidationErrorKind::MinProperties { limit } => {
            format!("must contain at least {limit} properties")
        }
        ValidationErrorKind::MaxProperties { limit } => {
            format!("must contain at most {limit} properties")
        }
        ValidationErrorKind::MultipleOf { multiple_of } => {
            format!("must be a multiple of {multiple_of}")
        }
        ValidationErrorKind::UniqueItems => "items must be unique".to_owned(),
        ValidationErrorKind::Format { format } => format!("must match format '{format}'"),
        ValidationErrorKind::Pattern { pattern } => format!("must match pattern '{pattern}'"),
        ValidationErrorKind::AnyOf { .. }
        | ValidationErrorKind::OneOfMultipleValid { .. }
        | ValidationErrorKind::OneOfNotValid { .. } => {
            "must match an allowed schema variant".to_owned()
        }
        _ => "does not match the input schema".to_owned(),
    }
}

fn format_enum_options(options: &serde_json::Value) -> String {
    let Some(items) = options.as_array() else {
        return "must be one of the allowed values".to_owned();
    };

    if items.is_empty() || items.len() > MAX_INLINE_ENUM_OPTIONS {
        return "must be one of the allowed values".to_owned();
    }

    let Some(formatted) = items
        .iter()
        .map(format_schema_primitive)
        .collect::<Option<Vec<_>>>()
    else {
        return "must be one of the allowed values".to_owned();
    };

    let joined = formatted.join(", ");
    format!("must be one of {joined}")
}

fn format_schema_primitive(value: &serde_json::Value) -> Option<String> {
    match value {
        serde_json::Value::Null => Some("null".to_owned()),
        serde_json::Value::Bool(flag) => Some(flag.to_string()),
        serde_json::Value::Number(number) => Some(number.to_string()),
        serde_json::Value::String(text) if text.len() <= MAX_INLINE_SCHEMA_STRING_LEN => {
            serde_json::to_string(text).ok()
        }
        _ => None,
    }
}

#[cfg(test)]
mod repair_tests {
    use super::*;
    use serde_json::json;

    struct Handler;
    #[async_trait::async_trait]
    impl PackageToolHandler for Handler {
        async fn call(&self, _: HandlerCall<'_>) -> Result<PackageToolResult, ErrorCode> {
            panic!("validation and repair must never execute the handler")
        }
    }

    #[test]
    fn repair_requires_matching_live_authoritative_schema_and_valid_candidate() {
        let schema = json!({
            "type": "object",
            "properties": {
                "projectId": {"type": "string", "maxLength": 120},
                "includeCompleted": {"type": "boolean"}
            },
            "additionalProperties": false
        });
        let entry = ToolEntry {
            package_id: "rox.activity-board".into(),
            release_version: Some("0.2.0".into()),
            contribution_id: "activity-board-show".into(),
            part: None,
            description: "Read activity board".into(),
            input_schema: schema.clone(),
            hint: ToolHint::Readonly,
            always_listed: true,
            requires: vec!["sessions.read".into()],
            max_result_bytes: DEFAULT_MAX_RESULT_BYTES,
            timeout: HANDLER_TIMEOUT,
            handler: Some(Arc::new(Handler)),
        };
        let registration = PackageToolRegistration {
            user_id: RoxUserIdStr::try_from("macro|owner@example.com".to_owned()).unwrap(),
            profile_id: Uuid::nil(),
            install_id: Uuid::nil(),
            package_id: entry.package_id.clone(),
            version: "0.2.0".into(),
            contribution_id: entry.contribution_id.clone(),
            generation: 1,
            authority_epoch: 1,
            description: entry.description.clone(),
            input_schema: schema,
            hint: entry.hint,
            always_listed: entry.always_listed,
            requires: entry.requires.clone(),
            max_result_bytes: entry.max_result_bytes,
        };
        let dispatcher = ToolDispatcher::new([entry.clone()], [entry.key()]);
        let input = json!({"projectId":"project-1","includeCompleted":"false"});
        assert!(dispatcher.validate(&registration, &input).is_err());
        let candidate = dispatcher.repair_input(&registration, &input).unwrap();
        assert_eq!(
            candidate,
            json!({"projectId":"project-1","includeCompleted":false})
        );
        assert!(dispatcher.validate(&registration, &candidate).is_ok());
        assert!(dispatcher.repair_input(&registration, &candidate).is_none());
        assert!(
            dispatcher
                .repair_input(
                    &registration,
                    &json!({"projectId":7,"includeCompleted":"true"})
                )
                .is_none()
        );
        let stale = ToolDispatcher::new(
            [ToolEntry {
                input_schema: json!({"type":"object"}),
                ..entry.clone()
            }],
            [entry.key()],
        );
        assert!(stale.repair_input(&registration, &input).is_none());
        let newer = ToolDispatcher::new(
            [ToolEntry {
                release_version: Some("0.2.1".into()),
                ..entry.clone()
            }],
            [entry.key()],
        );
        assert!(newer.repair_input(&registration, &input).is_none());
        let gated = ToolDispatcher::new([entry], Vec::<String>::new());
        assert!(gated.repair_input(&registration, &input).is_none());
    }
}
