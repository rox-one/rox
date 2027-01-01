//! The computer as tools of personal bots.

use std::sync::Arc;
use std::time::Duration;

use ai_toolset::transient_media::TransientImage;
use extension_packages::bot_computer::{
    Answer, ComputerHost, ComputerTool, PACKAGE_ID, VERSION, tools,
};
use extensions::{
    compose::dispatch::{HandlerCall, PackageToolHandler, ToolDispatcher, ToolEntry},
    domain::models::ErrorCode,
    inbound::agent_tools::ports::{Caller, PackageToolRegistration, PackageToolResult, ToolHint},
};
use tracing::Instrument;
use uuid::Uuid;

use super::service::{BotComputerService, StepEnd};
use crate::bot_machines::BotTools;

/// The longest a step may take: less than the agent's side waits for a tool.
const STEP_TIMEOUT: Duration = Duration::from_secs(34);

/// The longest a bot waits for its computer to come on. It comes on after that
/// too, so this is less than [`STEP_TIMEOUT`], which would say that it was
/// stopped.
const OPEN_PATIENCE: Duration = Duration::from_secs(30);

/// What a bot reads when that is over.
const STILL_STARTING: &str = "Your computer is still being turned on. Look at it with \
computer-screen in a moment.";

/// The most a tool answers with besides a picture: a file or a command's two
/// outputs, escaped.
const MOST_OF_AN_ANSWER: usize = 256 * 1024;

fn hint(tool: &ComputerTool) -> ToolHint {
    if tool.changes {
        ToolHint::Write
    } else {
        ToolHint::Readonly
    }
}

fn result(answer: Answer) -> PackageToolResult {
    PackageToolResult {
        text: answer.text,
        data: answer.data,
        shown: answer
            .screen
            .map(|png| TransientImage::png(&png))
            .into_iter()
            .collect(),
    }
}

/// One computer tool.
struct ComputerToolHandler<Host> {
    computers: Arc<BotComputerService<Host>>,
    tool: &'static str,
}

#[async_trait::async_trait]
impl<Host: ComputerHost> PackageToolHandler for ComputerToolHandler<Host> {
    async fn call(&self, call: HandlerCall<'_>) -> Result<PackageToolResult, ErrorCode> {
        let session = call.session_id.ok_or(ErrorCode::NotFound)?;
        let (computers, tool) = (Arc::clone(&self.computers), self.tool);
        let (user, input) = (call.user_id.clone(), call.input.clone());
        // On a task of its own: a turn that is cancelled stops waiting, and a
        // computer that is being turned on is still recorded.
        let step = tokio::spawn(
            async move {
                let Some(working) = computers.working_bot(&user, session).await? else {
                    return anyhow::Ok(None);
                };
                computers.step(&user, working, tool, &input).await.map(Some)
            }
            .in_current_span(),
        );
        let patience = if tool == "computer-open" {
            OPEN_PATIENCE
        } else {
            STEP_TIMEOUT
        };
        let Ok(ended) = tokio::time::timeout(patience, step).await else {
            return Ok(PackageToolResult::text(STILL_STARTING));
        };
        let ended = ended
            .map_err(anyhow::Error::from)
            .and_then(|ended| ended)
            .map_err(|error| {
                tracing::error!(?error, tool, "a bot's computer step failed");
                ErrorCode::HostUnavailable
            })?;
        match ended {
            None => Err(ErrorCode::NotFound),
            Some(StepEnd::Done(answer)) => Ok(result(answer)),
            Some(StepEnd::Refused(reason)) => {
                Ok(PackageToolResult::text(format!("Not done. {reason}")))
            }
        }
    }
}

/// The computer tools of personal bots.
pub(crate) struct ComputerTools<Host> {
    computers: Arc<BotComputerService<Host>>,
    dispatcher: ToolDispatcher,
}

impl<Host: ComputerHost> ComputerTools<Host> {
    /// The tools over `computers`.
    pub(crate) fn new(computers: Arc<BotComputerService<Host>>) -> Self {
        let entries: Vec<ToolEntry> = tools()
            .into_iter()
            .map(|tool| ToolEntry {
                package_id: PACKAGE_ID.to_owned(),
                release_version: None,
                contribution_id: tool.id.to_owned(),
                part: None,
                description: tool.description.to_owned(),
                hint: hint(&tool),
                input_schema: tool.input_schema,
                always_listed: false,
                requires: Vec::new(),
                max_result_bytes: MOST_OF_AN_ANSWER,
                timeout: STEP_TIMEOUT,
                handler: Some(Arc::new(ComputerToolHandler {
                    computers: Arc::clone(&computers),
                    tool: tool.id,
                })),
            })
            .collect();
        let allowed: Vec<String> = entries.iter().map(ToolEntry::key).collect();
        Self {
            computers,
            dispatcher: ToolDispatcher::new(entries, allowed).with_timeout(STEP_TIMEOUT),
        }
    }
}

#[async_trait::async_trait]
impl<Host: ComputerHost> BotTools for ComputerTools<Host> {
    async fn list(&self, caller: &Caller) -> anyhow::Result<Vec<PackageToolRegistration>> {
        let Some(session) = caller.session_id else {
            return Ok(Vec::new());
        };
        let working = self.computers.working_bot(&caller.user_id, session).await?;
        let Some(working) = working else {
            return Ok(Vec::new());
        };
        if !self.computers.may_work(working.bot).await? {
            return Ok(Vec::new());
        }
        let registration = |tool: ComputerTool| PackageToolRegistration {
            user_id: caller.user_id.clone(),
            // No install: every personal bot has it.
            profile_id: Uuid::nil(),
            install_id: Uuid::nil(),
            package_id: PACKAGE_ID.to_owned(),
            version: VERSION.to_owned(),
            contribution_id: tool.id.to_owned(),
            generation: 0,
            authority_epoch: 0,
            description: tool.description.to_owned(),
            hint: hint(&tool),
            input_schema: tool.input_schema,
            always_listed: false,
            requires: Vec::new(),
            max_result_bytes: MOST_OF_AN_ANSWER,
        };
        Ok(tools().into_iter().map(registration).collect())
    }

    fn package_id(&self) -> &'static str {
        PACKAGE_ID
    }

    fn offers(&self, contribution: &str) -> bool {
        tools().iter().any(|tool| tool.id == contribution)
    }

    fn dispatcher(&self) -> &ToolDispatcher {
        &self.dispatcher
    }
}
