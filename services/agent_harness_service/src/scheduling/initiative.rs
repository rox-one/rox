//! Personal bots' background initiative in this process: the models that look
//! around, with tools that can only read, and the chat proposals are posted in.

use std::sync::Arc;
use std::time::Duration;

use agent_loop::types::{ChatMessage, ChatMessageContent, Role};
use agent_loop::{AgentLoop, ReasoningEffort, StreamPart};
use agent_tools::{AiHost, ToolServiceContext, tools_for};
use ai_toolset::AsyncToolCollection;
use ai_usage_core::{AiFeature, UsageContext, UsageEvent, UsageRecorder};
use anyhow::{Context, Result};
use bot_id::BotId;
use channels_core::agent_dm::AgentDmRepo;
use entity_access_core::models::{BotAccessScope, EntityAccessReceipt};
use entity_access_core::ports::EntityAccessService;
use futures::StreamExt;
use memory_core::BotMemoryService as _;
use messages_core::api::MessageCommands;
use messages_core::models::{
    MessageAttribution, MessageParent, PostMessage, PostMessageNotificationPolicy,
};
use messages_core::service::MessageWrite;
use rox_user_id::user_id::RoxUserIdStr;
use scheduled_action_core::initiative::answers::{Posted, Refusal};
use scheduled_action_core::initiative::proposals::Proposal;
use scheduled_action_core::initiative::{
    BotChats, InitiativeBot, InitiativeRun, Initiatives, Look, Occasion, OwnerZones,
    ProposalWriter, Written,
};

use super::readers::Readers;
use super::run_results::ResultChats;
use crate::routine_code::OwnerTimeZones;
use request::{Known, Scouted};

pub(super) mod closed;
mod message;
mod request;
#[cfg(test)]
mod test;

/// How often mornings and settled events are looked for. A meeting's reminder
/// comes only minutes before it.
pub(super) const INTERVAL: Duration = Duration::from_secs(2 * 60);

/// Reads first and, only when that found something, writes to the owner. It is
/// the direct provider's, which may not train on what a look reads, and the
/// cheapest of its models that is careful enough with tools.
const MODEL: &str = "groq/openai/gpt-oss-120b";
const EFFORT: ReasoningEffort = ReasoningEffort::Medium;
/// The most steps the scout may take on a daily look.
const SCOUT_STEPS: usize = 40;
/// The most it may take after events: it is told where to start.
const SCOUT_EVENT_STEPS: usize = 15;
/// The most steps the writer may take, to read again what it relies on.
const WRITER_STEPS: usize = 12;

/// What a bot reads with on its own. Nothing here writes, sends, starts work
/// or loads other tools, and nothing reaches the web, where an address could
/// carry out what was read. Connected apps are left out: nothing says for sure
/// which of their tools only read.
const READ_TOOLS: &[&str] = &[
    "ContentSearch",
    "GetEntityProperties",
    "GetThread",
    "ListCalendarEvents",
    "ListCalendars",
    "ListEntities",
    "ListInboxes",
    "NameSearch",
    "ReadCalendarEvent",
    "ReadChannelMessageContext",
    "ReadChannelMessages",
    "ReadChannelThread",
    "ReadContent",
    "ReadDiscussion",
    "ReadMetadata",
];

/// Keep only the tools a bot reads with, by name and by what each declares.
/// Any other call finds no tool, whatever the bot's action modes allow.
fn only_reading<C>(mut tools: AsyncToolCollection<C>) -> AsyncToolCollection<C> {
    tools.tools.retain(|name, tool| {
        READ_TOOLS.contains(&name.as_str()) && tool.annotations.kind.read_only_hint()
    });
    tools.user_tools.clear();
    tools
}

/// The tools this host gives a bot that looks around.
fn read_tools() -> Result<AsyncToolCollection<ToolServiceContext>> {
    // The one host whose tools never wait for a person or load others.
    let tools =
        Arc::into_inner(tools_for(AiHost::Mcp).toolset).context("the toolset is already shared")?;
    Ok(only_reading(tools))
}

/// Records what a bot's look around spends as that bot's background work,
/// which its owner's daily limit is held against.
struct BackgroundOf {
    bot: BotId,
    recorder: Arc<dyn UsageRecorder>,
}

impl UsageRecorder for BackgroundOf {
    fn record(&self, mut event: UsageEvent) {
        event.bot_id = Some(self.bot.as_uuid());
        event.feature = AiFeature::BotBackground;
        self.recorder.record(event);
    }

    fn tracking(&self) -> Option<Arc<dyn ai_usage_core::tracking::UsageTracking>> {
        self.recorder.tracking()
    }
}

/// [`ProposalWriter`] over the agent loop and [`READ_TOOLS`].
pub(super) struct ReadingWriter {
    tools: Arc<AsyncToolCollection<ToolServiceContext>>,
    context: ToolServiceContext,
    readers: Arc<dyn Readers>,
}

impl ReadingWriter {
    /// Read with `context`'s services and write in the language `readers` know.
    pub(super) fn new(context: ToolServiceContext, readers: Arc<dyn Readers>) -> Result<Self> {
        Ok(Self {
            tools: Arc::new(read_tools()?),
            context,
            readers,
        })
    }

    /// What `bot` remembers of its owner. It looks around without it too.
    async fn notes(&self, bot: &InitiativeBot) -> Vec<String> {
        let memory = &self.context.memory_tool_context.service;
        match memory.bot_entries(&bot.owner, bot.bot_id).await {
            Ok(entries) => entries
                .unwrap_or_default()
                .into_iter()
                .map(|entry| entry.content)
                .collect(),
            Err(error) => {
                tracing::warn!(?error, "could not read a bot's memory");
                Vec::new()
            }
        }
    }

    /// What [`MODEL`] answers `asked` after reading for `bot` in at most `steps`.
    #[tracing::instrument(
        name = "bot_initiative.ask",
        skip_all,
        fields(bot_id = %bot.bot_id, model = MODEL, calls = tracing::field::Empty),
        err
    )]
    async fn ask(
        &self,
        bot: &InitiativeBot,
        run: &InitiativeRun,
        steps: usize,
        asked: String,
    ) -> Result<String> {
        run.goes_on().await?;
        let recorder: Arc<dyn UsageRecorder> = Arc::new(BackgroundOf {
            bot: bot.bot_id,
            recorder: Arc::clone(&self.context.recorder),
        });
        // What the tools themselves ask a model is the bot's work too.
        let mut context = self.context.clone();
        context.recorder = Arc::clone(&recorder);

        let agent = AgentLoop::new(recorder)
            .with_model(MODEL)
            .with_private_reach()
            .with_reasoning_effort(EFFORT)
            .with_max_turns(steps);
        let system = agent_prompts::compose(&[
            &agent_prompts::DIRECT_TOOL_USE_PROMPT,
            &agent_prompts::privacy::PROMPT,
            &identity(bot),
        ]);
        let mut session = agent
            .session(
                Arc::clone(&self.tools) as _,
                Arc::new(context),
                system,
                UsageContext::new(AiFeature::BotBackground, bot.owner.clone()),
            )
            .await;
        let messages = agent_loop::to_rig_messages(&[ChatMessage {
            content: ChatMessageContent::Text(asked),
            role: Role::User,
            attachments: None,
        }]);

        let mut output = String::new();
        let mut calls = 0_u32;
        let mut stream = session.send_message(messages).await?;
        while let Some(part) = stream.next().await {
            match part? {
                StreamPart::Content(text) => output.push_str(&text),
                // One model call ended: ask before the next. Dropping the
                // stream ends the loop.
                StreamPart::Usage(_) => {
                    calls += 1;
                    run.goes_on().await?;
                }
                _ => {}
            }
        }
        tracing::Span::current().record("calls", calls);
        Ok(output)
    }
}

#[async_trait::async_trait]
impl ProposalWriter for ReadingWriter {
    #[tracing::instrument(
        name = "bot_initiative.write",
        skip_all,
        fields(bot_id = %bot.bot_id, found = tracing::field::Empty),
        err
    )]
    async fn write(
        &self,
        bot: &InitiativeBot,
        look: &Look,
        refused: &[Refusal],
        run: &InitiativeRun,
    ) -> Result<Written> {
        let (notes, wording) = tokio::join!(self.notes(bot), self.readers.wording(&bot.owner));
        let known = Known {
            bot,
            notes: &notes,
            refused,
            wording,
        };
        let steps = match look {
            Look::Scheduled => SCOUT_STEPS,
            Look::Events(_) => SCOUT_EVENT_STEPS,
        };
        let asked = request::scouting(&known, look);
        // What is read is the owner's mail and chats: no trace may show it.
        let scout = self.ask(bot, run, steps, asked);
        let scouted = genai_telemetry::withhold_content(scout).await?;
        let scouted = request::scouted(&scouted)?;
        tracing::Span::current().record("found", matches!(scouted, Scouted::Finds(_)));
        match scouted {
            Scouted::Nothing(silence) => Ok(Written {
                silence,
                ..Written::default()
            }),
            Scouted::Finds(finds) => {
                let asked = request::request(&known, look, &finds);
                let writer = self.ask(bot, run, WRITER_STEPS, asked);
                let written = genai_telemetry::withhold_content(writer).await?;
                request::written(&written)
            }
        }
    }
}

fn identity(bot: &InitiativeBot) -> String {
    format!(
        "You are {}, a personal assistant of {}. Current UTC time: {}.\nYour owner's \
         instructions to you:\n{}",
        bot.name,
        bot.owner,
        chrono::Utc::now(),
        bot.instructions,
    )
}

/// [`BotChats`] over bots' direct conversations with their owners.
pub(super) struct DirectChats<Channels, Access> {
    pub(super) channels: Channels,
    pub(super) messages: Arc<dyn MessageCommands>,
    pub(super) access: Arc<Access>,
    pub(super) readers: Arc<dyn Readers>,
}

impl<Channels: AgentDmRepo, Access: EntityAccessService> DirectChats<Channels, Access> {
    /// Post `content` as `bot` in its chat with `owner`, under `id` if given.
    async fn post_as(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
        id: Option<uuid::Uuid>,
        content: String,
        notification_policy: PostMessageNotificationPolicy,
    ) -> Result<()> {
        let chat = self
            .channels
            .ensure(owner.clone(), bot)
            .await
            .map_err(anyhow::Error::from)?
            .dm;
        let parent = MessageParent::Channel(chat.channel_id);
        let access: EntityAccessReceipt<MessageWrite> = self
            .access
            .generate_bot_entity_access_receipt(
                bot,
                BotAccessScope::user(owner.clone()),
                &parent.entity_id(),
                parent.access_entity_type(),
            )
            .await
            .map_err(anyhow::Error::from)?;
        self.messages
            .post(
                access,
                PostMessage {
                    id,
                    attribution: MessageAttribution::ActingUser,
                    notification_policy,
                    content,
                    thread_id: None,
                    anchor: None,
                    mentions: Vec::new(),
                    attachments: Vec::new(),
                    nonce: None,
                },
            )
            .await
            .map_err(anyhow::Error::from)?;
        Ok(())
    }
}

#[async_trait::async_trait]
impl<Channels: AgentDmRepo, Access: EntityAccessService> BotChats
    for DirectChats<Channels, Access>
{
    async fn post(
        &self,
        bot: &InitiativeBot,
        proposals: &[Proposal],
        occasion: Occasion,
    ) -> Result<Posted> {
        let wording = self.readers.wording(&bot.owner).await;
        let text = message::message(proposals, occasion, wording);
        let message_id = rox_uuid::generate_uuid_v7();
        let policy = PostMessageNotificationPolicy::Default;
        self.post_as(
            &bot.owner,
            bot.bot_id,
            Some(message_id),
            text.clone(),
            policy,
        )
        .await?;
        Ok(Posted { message_id, text })
    }
}

#[async_trait::async_trait]
impl<Channels: AgentDmRepo, Access: EntityAccessService> ResultChats
    for DirectChats<Channels, Access>
{
    async fn post_quietly(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot: BotId,
        id: uuid::Uuid,
        text: String,
    ) -> Result<()> {
        self.post_as(
            owner,
            bot,
            Some(id),
            text,
            PostMessageNotificationPolicy::Silent,
        )
        .await
    }
}

/// Owners' zones from their calendars.
pub(super) struct CalendarZones(pub(super) Arc<dyn OwnerTimeZones>);

#[async_trait::async_trait]
impl OwnerZones for CalendarZones {
    async fn time_zone(&self, owner: &RoxUserIdStr<'static>) -> Option<String> {
        self.0.time_zone(owner).await
    }
}

/// Puts [`Initiatives`] together from what the harness composes after the
/// scheduler.
pub(super) type Compose =
    Arc<dyn Fn(Arc<dyn ProposalWriter>, Arc<dyn BotChats>) -> Initiatives + Send + Sync>;
