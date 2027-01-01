//! Personal bots' background initiative in this process: the models that look
//! around, with what tools
//! that can only read gathered for them, and the chat proposals are posted in.

use std::sync::Arc;
use std::time::Duration;

use agent_loop::types::{ChatMessage, ChatMessageContent, Role};
use agent_loop::{AgentLoop, ReasoningEffort, StreamPart};
use agent_tools::{AiHost, ToolServiceContext, tools_for};
use ai_toolset::{AsyncToolCollection, RequestContext, ToolSet as _};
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
use scheduled_action_core::initiative::answers::Posted;
use scheduled_action_core::initiative::proposals::Proposal;
use scheduled_action_core::initiative::questions::Question;
use scheduled_action_core::initiative::settings::ProposalKind;
use scheduled_action_core::initiative::{
    BotChats, InitiativeBot, InitiativeRun, InitiativeStopped, Initiatives, Knowledge, Look,
    Occasion, OwnerZones, ProposalWriter, Written,
};

use super::readers::Readers;
use super::run_results::ResultChats;
use crate::private_budget::{PrivateBudget, Share, estimated};
use crate::routine_code::OwnerTimeZones;
use digest::{Gatherer, Reads};
use request::{Chosen, Known, MOST_OPENED};

pub(super) mod closed;
mod digest;
mod message;
pub(super) mod profile;
mod request;
#[cfg(test)]
mod test;

/// How often mornings and settled events are looked for. A meeting's reminder
/// comes only minutes before it.
pub(super) const INTERVAL: Duration = Duration::from_secs(2 * 60);

/// Chooses from a list what is worth it and, only when something is, reads
/// that and writes to the owner. It is the direct provider's, which may not
/// train on what a look reads.
const MODEL: &str = "groq/openai/gpt-oss-120b";

/// The most tokens one request may take, its answer included: a look asks for
/// two at most. Less than the provider takes in a minute, whatever it counts.
const REQUEST_TOKENS: u64 = 7_500;
/// The most a look may take, and what has to be left of the day to start one.
const LOOK_TOKENS: u64 = 2 * REQUEST_TOKENS;
/// The most tokens of a choice, with the thinking before it.
const CHOICE_TOKENS: u64 = 1_200;
/// The most tokens of the proposals, with the thinking before them.
const PROPOSALS_TOKENS: u64 = 2_500;
/// The most characters of what the owner told the bot to be.
const LONGEST_INSTRUCTIONS: usize = 1_500;
/// How long a request waits for its turn. Both of a look fit in its time.
const PATIENCE: Duration = Duration::from_secs(4 * 60);
/// How long one tool may read.
const READ_TIME: Duration = Duration::from_secs(20);

/// What is read for a bot on its own, by code: the model gets no tools. Nothing here writes, sends, starts work
/// or loads other tools, and nothing reaches the web, where an address could
/// carry out what was read. Connected apps are left out: nothing says for sure
/// which of their tools only read.
const READ_TOOLS: &[&str] = &[
    "GetThread",
    "ListCalendarEvents",
    "ListEntities",
    "ReadCalendarEvent",
    "ReadChannelMessages",
    "ReadContent",
    "ReadDiscussion",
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

/// The tools as `owner`, with the rights they have anyway.
struct OwnerReads<'a> {
    tools: &'a AsyncToolCollection<ToolServiceContext>,
    context: &'a ToolServiceContext,
    owner: &'a RoxUserIdStr<'static>,
}

#[async_trait::async_trait]
impl Reads for OwnerReads<'_> {
    async fn read(
        &self,
        tool: &'static str,
        asked: serde_json::Value,
    ) -> Option<serde_json::Value> {
        let request = RequestContext::new(self.owner.clone());
        let reading = self
            .tools
            .try_tool_call(self.context.clone(), request, tool, &asked);
        // What went wrong can quote what was read.
        match tokio::time::timeout(READ_TIME, reading).await {
            Ok(Ok(Ok(answer))) => Some(answer),
            Ok(Ok(Err(_))) => {
                tracing::warn!(tool, "a tool could not read for a bot");
                None
            }
            Ok(Err(_)) => {
                tracing::error!(tool, "a bot's reading asked a tool in the wrong way");
                None
            }
            Err(_) => {
                tracing::warn!(tool, "a tool read for a bot too long");
                None
            }
        }
    }
}

/// [`ProposalWriter`] over [`READ_TOOLS`] and one model without tools.
pub(super) struct ReadingWriter {
    tools: AsyncToolCollection<ToolServiceContext>,
    context: ToolServiceContext,
    readers: Arc<dyn Readers>,
    budget: Arc<dyn PrivateBudget>,
}

impl ReadingWriter {
    /// Read with `context`'s services, write in the language `readers` know and
    /// spend from `budget`.
    pub(super) fn new(
        context: ToolServiceContext,
        readers: Arc<dyn Readers>,
        budget: Arc<dyn PrivateBudget>,
    ) -> Result<Self> {
        Ok(Self {
            tools: read_tools()?,
            context,
            readers,
            budget,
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

    /// What [`MODEL`] answers `asked`, in at most `answer` tokens.
    #[tracing::instrument(
        name = "bot_initiative.ask",
        skip_all,
        fields(bot_id = %bot.bot_id, model = MODEL, tokens = tracing::field::Empty),
        err
    )]
    async fn ask(
        &self,
        bot: &InitiativeBot,
        run: &InitiativeRun,
        system: String,
        asked: String,
        effort: ReasoningEffort,
        answer: u64,
    ) -> Result<String> {
        let tokens = estimated(&system) + estimated(&asked) + answer;
        tracing::Span::current().record("tokens", tokens);
        if !self.budget.take(Share::Looks, tokens, PATIENCE).await? {
            return Err(InitiativeStopped::NoRoom.into());
        }
        // Waiting for its turn can take minutes.
        run.goes_on().await?;
        let recorder: Arc<dyn UsageRecorder> = Arc::new(BackgroundOf {
            bot: bot.bot_id,
            recorder: Arc::clone(&self.context.recorder),
        });
        let agent = AgentLoop::new(recorder)
            .with_model(MODEL)
            .with_private_reach()
            .with_reasoning_effort(effort)
            .with_max_tokens(answer)
            .with_max_turns(1);
        let mut session = agent
            .session(
                Arc::new(AsyncToolCollection::<()>::new()) as _,
                Arc::new(()),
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
        let mut stream = session.send_message(messages).await?;
        while let Some(part) = stream.next().await {
            if let StreamPart::Content(text) = part? {
                output.push_str(&text);
            }
        }
        Ok(output)
    }

    /// The items of the owner's day worth opening, or why there are none.
    async fn choose(
        &self,
        known: &Known<'_>,
        gatherer: &Gatherer<'_>,
        run: &InitiativeRun,
    ) -> Result<std::result::Result<Vec<digest::Item>, Option<String>>> {
        let bot = known.bot;
        let repeating = bot.plan.kinds.contains(&ProposalKind::Automation);
        let items = gatherer.day(bot.last_look_at, repeating).await?;
        let system = identity(bot);
        let [before, after] = request::choosing(known);
        let room = room([&system, &before, &after], CHOICE_TOKENS);
        let (items, list) = digest::listed(items, room);
        if items.is_empty() {
            return Ok(Err(None));
        }
        let asked = format!("{before}{list}{after}");
        let effort = ReasoningEffort::Low;
        let answer = self.ask(bot, run, system, asked, effort, CHOICE_TOKENS);
        Ok(match request::chosen(&answer.await?)? {
            Chosen::Nothing(silence) => Err(silence),
            Chosen::Items(numbers) => Ok(digest::numbered(&items, &numbers, MOST_OPENED)),
        })
    }

    async fn write_about(
        &self,
        known: &Known<'_>,
        look: &Look,
        run: &InitiativeRun,
    ) -> Result<Written> {
        let bot = known.bot;
        let reads = OwnerReads {
            tools: &self.tools,
            context: &self.context,
            owner: &bot.owner,
        };
        let gatherer = Gatherer {
            reads: &reads,
            owner: bot.owner.as_ref(),
            now: chrono::Utc::now(),
        };
        let (items, left_out) = match look {
            Look::Scheduled => match self.choose(known, &gatherer, run).await? {
                Ok(items) => (items, 0),
                Err(silence) => {
                    return Ok(Written {
                        silence,
                        ..Written::default()
                    });
                }
            },
            // What came is known, so nothing has to be chosen.
            Look::Events(signals) => {
                let items = gatherer.events(signals, MOST_OPENED).await;
                let left_out = signals.len().saturating_sub(items.len());
                (items, left_out)
            }
        };
        tracing::Span::current().record("opened", items.len());
        let system = identity(bot);
        let [before, after] = request::writing(known, look, left_out);
        let room = room([&system, &before, &after], PROPOSALS_TOKENS);
        let Some(opened) = gatherer.open(&items, room).await else {
            return Ok(Written::default());
        };
        let asked = format!("{before}{opened}{after}");
        let effort = ReasoningEffort::Medium;
        let answer = self.ask(bot, run, system, asked, effort, PROPOSALS_TOKENS);
        request::written(&answer.await?, &items)
    }
}

/// The tokens a request has left for the owner's items beside `texts` and an
/// answer of `answer`.
fn room(texts: [&str; 3], answer: u64) -> u64 {
    let taken: u64 = texts.into_iter().map(estimated).sum();
    REQUEST_TOKENS.saturating_sub(taken + answer)
}

#[async_trait::async_trait]
impl ProposalWriter for ReadingWriter {
    async fn has_room(&self) -> Result<bool> {
        self.budget.has_room(Share::Looks, LOOK_TOKENS).await
    }

    #[tracing::instrument(
        name = "bot_initiative.write",
        skip_all,
        fields(bot_id = %bot.bot_id, opened = tracing::field::Empty),
        err
    )]
    async fn write(
        &self,
        bot: &InitiativeBot,
        look: &Look,
        knowledge: &Knowledge,
        run: &InitiativeRun,
    ) -> Result<Written> {
        let (notes, wording) = tokio::join!(self.notes(bot), self.readers.wording(&bot.owner));
        let known = Known {
            bot,
            notes: &notes,
            refused: &knowledge.refused,
            owner: &knowledge.owner,
            wording,
        };
        // What is read is the owner's mail and chats: no trace may show it.
        genai_telemetry::withhold_content(self.write_about(&known, look, run)).await
    }
}

/// Who the model is, for whom, and when.
fn identity(bot: &InitiativeBot) -> String {
    let instructions: String = bot
        .instructions
        .chars()
        .take(LONGEST_INSTRUCTIONS)
        .collect();
    let identity = format!(
        "You are {}, a personal assistant of {}. Current UTC time: {}.\nYour owner's \
         instructions to you:\n{}",
        bot.name,
        bot.owner,
        chrono::Utc::now().format("%Y-%m-%d %H:%M"),
        instructions,
    );
    agent_prompts::compose(&[&agent_prompts::privacy::PROMPT, &identity])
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

    async fn ask(
        &self,
        bot: &InitiativeBot,
        question: &Question,
        message_id: uuid::Uuid,
    ) -> Result<()> {
        let wording = self.readers.wording(&bot.owner).await;
        let text = message::question(question, wording);
        let policy = PostMessageNotificationPolicy::Default;
        self.post_as(&bot.owner, bot.bot_id, Some(message_id), text, policy)
            .await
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
