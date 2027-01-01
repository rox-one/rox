//! The models direct calls run on, and what one request looks like for each.
//!
//! A direct call goes straight to one provider, never through a gateway that
//! may pick another one (see [`crate::direct_policy`]). So a rate limit or an
//! outage of one of its models is answered by that provider's next model:
//! limits are counted per model
//! (<https://console.groq.com/docs/rate-limits>).

use bytes::Bytes;
use rig_core::http_client;
use serde_json::{Map, Value, json};

use super::types::Model;

#[cfg(test)]
mod test;

/// The provider every direct call goes to.
pub(crate) const DIRECT_PROVIDER: &str = "groq";

/// The provider's own host. Its terms forbid training on requests
/// (<https://console.groq.com/docs/legal/services-agreement>, section 4.2).
const DIRECT_HOST: &str = "api.groq.com";

/// Whether `base_url` is the provider itself, not a gateway or a stand-in that
/// `GROQ_API_BASE` names.
pub(crate) fn is_the_provider(base_url: &str) -> bool {
    reqwest::Url::parse(base_url)
        .is_ok_and(|url| url.scheme() == "https" && url.host_str() == Some(DIRECT_HOST))
}

const GPT_OSS_120B: &str = "openai/gpt-oss-120b";

/// The images one request may carry (<https://console.groq.com/docs/vision>).
const MAX_IMAGES: usize = 3;
const OMITTED_IMAGE: &str =
    "[An earlier image was left out: this model reads only the newest three images.]";

/// The request fields the provider's Chat Completions API takes. A call may
/// have been written for another provider, whose own settings it refuses.
const REQUEST_FIELDS: &[&str] = &[
    "messages",
    "max_completion_tokens",
    "max_tokens",
    "parallel_tool_calls",
    "response_format",
    "seed",
    "stop",
    "stream",
    "stream_options",
    "temperature",
    "tool_choice",
    "tools",
    "top_p",
];

/// How long a model thinks before it answers. Every model here takes `low`
/// (<https://console.groq.com/docs/reasoning>). Other values were written for
/// another provider's model: some are refused, and the higher ones would spend
/// the limits on thinking.
const REASONING_EFFORT: &str = "reasoning_effort";

/// Assistant-message fields holding a model's reasoning, which the provider
/// does not accept back.
const REASONING_FIELDS: &[&str] = &["reasoning", "reasoning_content", "reasoning_details"];

/// Error codes of a 400 or 404 that another model may still answer.
const MODEL_ERROR_CODES: &[&str] = &["model_decommissioned", "model_not_found", "tool_use_failed"];

/// One model a direct call may run on.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct DirectModel {
    /// The id the provider's API takes.
    id: &'static str,
    reads_images: bool,
    max_output_tokens: u64,
    /// The setting that keeps reasoning out of the answer.
    hide_reasoning: (&'static str, HideReasoning),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum HideReasoning {
    Format,
    Exclude,
}

impl HideReasoning {
    fn value(self) -> Value {
        match self {
            Self::Format => json!("hidden"),
            Self::Exclude => json!(false),
        }
    }
}

/// In the order they are tried: the one that reads images and calls tools in
/// parallel first (<https://console.groq.com/docs/models>).
const DIRECT_MODELS: [DirectModel; 3] = [
    DirectModel {
        id: "qwen/qwen3.8-27b",
        reads_images: true,
        max_output_tokens: 16_384,
        hide_reasoning: ("reasoning_format", HideReasoning::Format),
    },
    DirectModel {
        id: GPT_OSS_120B,
        reads_images: false,
        max_output_tokens: 65_536,
        hide_reasoning: ("include_reasoning", HideReasoning::Exclude),
    },
    DirectModel {
        id: "openai/gpt-oss-20b",
        reads_images: false,
        max_output_tokens: 65_536,
        hide_reasoning: ("include_reasoning", HideReasoning::Exclude),
    },
];

/// The model a direct call runs on when the one asked for is another
/// provider's.
pub(crate) const DIRECT_DEFAULT_MODEL: &str = DIRECT_MODELS[0].id;

/// One attempt of a direct call.
#[derive(Debug)]
pub(crate) struct DirectAttempt {
    pub(crate) model: &'static str,
    pub(crate) body: Bytes,
}

/// The attempts that may answer `body`, in order: the model it names, then the
/// others. Models that cannot read its images are left out. Empty when the
/// request names no model a direct call may run on.
pub(crate) fn attempts(body: &[u8]) -> Vec<DirectAttempt> {
    let Ok(Value::Object(mut request)) = serde_json::from_slice::<Value>(body) else {
        return Vec::new();
    };
    let Some(first) = request
        .get("model")
        .and_then(Value::as_str)
        .and_then(|id| DIRECT_MODELS.iter().find(|model| model.id == id))
    else {
        return Vec::new();
    };
    request.retain(|field, value| {
        REQUEST_FIELDS.contains(&field.as_str()) || (field == REASONING_EFFORT && value == "low")
    });
    let images = request
        .get_mut("messages")
        .and_then(Value::as_array_mut)
        .is_some_and(|messages| {
            drop_reasoning(messages);
            keep_newest_images(messages)
        });
    std::iter::once(first)
        .chain(DIRECT_MODELS.iter().filter(|model| *model != first))
        .filter(|model| model.reads_images || !images)
        .filter_map(|model| {
            Some(DirectAttempt {
                model: model.id,
                body: request_for(model, request.clone())?,
            })
        })
        .collect()
}

fn request_for(model: &DirectModel, mut request: Map<String, Value>) -> Option<Bytes> {
    request.insert("model".to_owned(), model.id.into());
    let (field, hide) = model.hide_reasoning;
    request.insert(field.to_owned(), hide.value());
    for field in ["max_tokens", "max_completion_tokens"] {
        if let Some(limit) = request.get_mut(field)
            && let Some(asked) = limit.as_u64()
        {
            *limit = asked.min(model.max_output_tokens).into();
        }
    }
    serde_json::to_vec(&request).ok().map(Bytes::from)
}

fn drop_reasoning(messages: &mut [Value]) {
    for message in messages.iter_mut().filter_map(Value::as_object_mut) {
        message.retain(|field, _| !REASONING_FIELDS.contains(&field.as_str()));
    }
}

/// Replace every image but the newest [`MAX_IMAGES`] with a note. Whether the
/// request carries any image.
fn keep_newest_images(messages: &mut [Value]) -> bool {
    let mut seen = 0;
    for part in messages
        .iter_mut()
        .rev()
        .filter_map(|message| message.get_mut("content")?.as_array_mut())
        .flat_map(|parts| parts.iter_mut().rev())
    {
        if part.get("type").is_some_and(|kind| kind == "image_url") {
            seen += 1;
            if seen > MAX_IMAGES {
                *part = json!({ "type": "text", "text": OMITTED_IMAGE });
            }
        }
    }
    seen > 0
}

/// Whether another model may answer after this failure: the model's limit is
/// spent, it is overloaded or gone, or the provider could not be reached. A
/// refused key or a malformed request fails the same way on every model.
pub(crate) fn another_model_may_answer(error: &http_client::Error) -> bool {
    match error {
        http_client::Error::InvalidStatusCode(status) => status_is_the_models(status.as_u16()),
        http_client::Error::InvalidStatusCodeWithMessage(status, body) => {
            status_is_the_models(status.as_u16())
                || (matches!(status.as_u16(), 400 | 404) && names_a_model_error(body))
        }
        http_client::Error::Instance(error) => error
            .downcast_ref::<super::metering::MeteringError>()
            .is_none(),
        _ => false,
    }
}

/// The failure as a log field: the status, never the provider's words, which
/// can quote the request.
pub(crate) fn status_of(error: &http_client::Error) -> Option<u16> {
    match error {
        http_client::Error::InvalidStatusCode(status)
        | http_client::Error::InvalidStatusCodeWithMessage(status, _) => Some(status.as_u16()),
        _ => None,
    }
}

/// 413 is a request over the model's own tokens-per-minute limit, and 498 the
/// provider's "capacity exceeded".
fn status_is_the_models(status: u16) -> bool {
    matches!(status, 408 | 413 | 429 | 498 | 500..=599)
}

fn names_a_model_error(body: &str) -> bool {
    serde_json::from_str::<Value>(body).is_ok_and(|body| {
        body.pointer("/error/code")
            .and_then(Value::as_str)
            .is_some_and(|code| MODEL_ERROR_CODES.contains(&code))
    })
}

/// The API id of the direct model the routing id `model` names, if direct calls
/// run on it.
pub(crate) fn direct_model_id(model: &str) -> Option<&'static str> {
    let asked = Model::try_from(model).ok()?;
    if asked.provider() != DIRECT_PROVIDER {
        return None;
    }
    DIRECT_MODELS
        .iter()
        .map(|model| model.id)
        .find(|id| *id == asked.name() || (asked.name() == "gpt-oss-120b" && *id == GPT_OSS_120B))
}
