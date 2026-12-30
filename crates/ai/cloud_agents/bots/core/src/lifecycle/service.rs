//! Pausing and deleting across the domains that hold a bot's work.

use std::sync::Arc;

use super::*;
use crate::{
    ports::BotService,
    proposals::{BotChangeGate, PersonalBotChanges, RequestedChange},
};

/// How long a deletion is left to the request that began it.
const DELETION_GRACE: chrono::Duration = chrono::Duration::minutes(1);

/// Deletions one sweep finishes.
const DELETIONS_PER_SWEEP: u16 = 50;

/// Pauses and deletes bots through the services that hold their work.
pub struct BotLifecycleService<Bots, Repo> {
    bots: Bots,
    repo: Repo,
    runs: Arc<dyn BotRuns>,
    routines: Arc<dyn BotRoutineBlocks>,
    approvals: Option<Arc<dyn BotActionApprovals>>,
    cleanup: Vec<Arc<dyn BotCleanupStep>>,
}

impl<Bots, Repo> BotLifecycleService<Bots, Repo> {
    /// Compose the services at the service root. `cleanup` lists what a
    /// deletion removes after the bot's runs are stopped.
    pub fn new(
        bots: Bots,
        repo: Repo,
        runs: Arc<dyn BotRuns>,
        routines: Arc<dyn BotRoutineBlocks>,
        cleanup: Vec<Arc<dyn BotCleanupStep>>,
    ) -> Self {
        Self {
            bots,
            repo,
            runs,
            routines,
            approvals: None,
            cleanup,
        }
    }

    /// Withdraw open action requests (pending or unused approved) when pausing
    /// or deleting a bot.
    pub fn with_action_approvals(mut self, approvals: Arc<dyn BotActionApprovals>) -> Self {
        self.approvals = Some(approvals);
        self
    }
}

/// Log a failed part of a change that is itself stored, and answer that the
/// same request finishes it.
fn unfinished(part: &'static str, message: &'static str) -> impl Fn(anyhow::Error) -> BotError {
    move |error| {
        tracing::error!(error = ?error, part, "a bot lifecycle change is unfinished");
        BotError::Unavailable(message.to_owned())
    }
}

impl<Bots, Repo: BotLifecycleRepo> BotLifecycleService<Bots, Repo> {
    async fn stop_and_close(
        &self,
        owner: &RoxUserIdStr<'static>,
        bot_id: BotId,
    ) -> Result<(), anyhow::Error> {
        self.runs.stop(owner, bot_id, RunsToStop::All).await?;
        self.runs.close_chats(owner, bot_id).await
    }

    /// Remove what a deleted bot kept. A failed step does not hold back the
    /// others, except that nothing is removed under a run that still goes on.
    async fn clean_up(&self, deletion: &BotDeletion) -> Result<(), BotError> {
        const MESSAGE: &str =
            "The bot is deleted, but some of its data is still being removed. Try again to finish.";

        let owner = &deletion.user_id;
        let bot_id = deletion.bot_id;
        self.stop_and_close(owner, bot_id)
            .await
            .map_err(unfinished("runs", MESSAGE))?;
        if let Some(approvals) = &self.approvals {
            approvals
                .cancel_open(bot_id)
                .await
                .map_err(unfinished("action_approvals", MESSAGE))?;
        }

        let mut failed = None;
        for step in &self.cleanup {
            if let Err(error) = step.run(owner, bot_id).await {
                failed = Some(unfinished(step.name(), MESSAGE)(error));
            }
        }
        if let Some(failed) = failed {
            return Err(failed);
        }
        self.repo.finish_deletion(bot_id).await?;
        tracing::info!(%bot_id, "finished deleting a bot");
        Ok(())
    }
}

#[async_trait::async_trait]
impl<Bots, Repo> BotLifecycle for BotLifecycleService<Bots, Repo>
where
    Bots: BotService + BotChangeGate + PersonalBotChanges,
    Repo: BotLifecycleRepo,
{
    async fn pause(
        &self,
        user: RoxUserIdStr<'static>,
        caller: BotCaller,
        bot_id: BotId,
    ) -> Result<BotPause, BotError> {
        const MESSAGE: &str =
            "The bot is paused, but some of its work may still be stopping. Pause it again.";

        self.bots.personal_bot(user.clone(), bot_id).await?;
        // Stored first: from here on every action asks whether the bot is paused.
        let pause = self
            .repo
            .pause(bot_id, caller.into())
            .await?
            .ok_or_else(|| BotError::NotFound("bot not found".to_owned()))?;

        self.routines
            .set_bot_paused(&user, bot_id)
            .await
            .map_err(unfinished("routines", MESSAGE))?;
        // A bot that pauses itself from a chat still answers there; its next
        // action is refused like any other.
        let paused_itself = caller
            == BotCaller::Program {
                bot_id: Some(bot_id),
            };
        let runs = if paused_itself {
            RunsToStop::Unattended
        } else {
            RunsToStop::All
        };
        self.runs
            .stop(&user, bot_id, runs)
            .await
            .map_err(unfinished("runs", MESSAGE))?;
        if let Some(approvals) = &self.approvals {
            approvals
                .cancel_open(bot_id)
                .await
                .map_err(unfinished("action_approvals", MESSAGE))?;
        }
        Ok(pause)
    }

    async fn resume(
        &self,
        user: RoxUserIdStr<'static>,
        caller: BotCaller,
        bot_id: BotId,
    ) -> Result<(), BotError> {
        const MESSAGE: &str =
            "The bot works again, but its routines are still on hold. Resume it again.";

        if caller != BotCaller::Owner {
            return Err(BotError::OwnerOnly(
                "Only the owner of a bot can resume it. Tell them to resume it in the app.",
            ));
        }
        self.bots.personal_bot(user.clone(), bot_id).await?;
        self.repo.resume(bot_id).await?;
        self.routines
            .clear_bot_paused(&user, bot_id)
            .await
            .map_err(unfinished("routines", MESSAGE))
    }

    async fn delete(
        &self,
        user: RoxUserIdStr<'static>,
        caller: BotCaller,
        bot_id: BotId,
    ) -> Result<(), BotError> {
        // A deleted bot is gone for the gate and the bot service alike.
        let deleted = match self
            .bots
            .hold_for_owner(user.clone(), caller, RequestedChange::Delete(bot_id))
            .await
        {
            Ok(_) => self.bots.delete_bot(user.clone(), bot_id).await,
            Err(error) => Err(error),
        };
        let gone = match deleted {
            Ok(()) => None,
            Err(BotError::NotFound(message)) => Some(message),
            Err(error) => return Err(error),
        };
        match (self.repo.deletion(&user, bot_id).await?, gone) {
            (Some(deletion), _) if deletion.finished => Ok(()),
            (Some(deletion), _) => self.clean_up(&deletion).await,
            // A team's bot keeps nothing of its own elsewhere.
            (None, None) => Ok(()),
            (None, Some(message)) => Err(BotError::NotFound(message)),
        }
    }

    async fn finish_deletions(&self) -> Result<usize, BotError> {
        let deletions = self
            .repo
            .unfinished_deletions(Utc::now() - DELETION_GRACE, DELETIONS_PER_SWEEP)
            .await?;
        let mut finished = 0;
        for deletion in deletions {
            // Logged where it failed; the next sweep tries again.
            if self.clean_up(&deletion).await.is_ok() {
                finished += 1;
            }
        }
        Ok(finished)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{
        Agent, AgentChannelScope, AgentMcpServers, AuthenticatedBot, Bot, BotChannel,
        BotChannelListCaller, BotKind, BotOwner, BotOwnerProfile, BotToken, ChannelBot,
        CreateAgentRequest, CreateBotRequest, CreateBotTokenRequest, CreateBotTokenResponse,
        CreateChannelScopedBotRequest, CreateChannelScopedBotResponse, PatchAgentRequest,
        PatchBotRequest, UpdateAgentRequest,
    };
    use crate::proposals::{BotEdit, BotProposal};
    use entity_access_core::models::{EntityAccessReceipt, MemberParticipantRole};
    use std::sync::Mutex;
    use uuid::Uuid;

    struct FakeBots {
        agent: Agent,
    }

    impl FakeBots {
        fn personal(owner: RoxUserIdStr<'static>, bot_id: BotId) -> Self {
            let now = Utc::now();
            Self {
                agent: Agent {
                    bot: Bot {
                        id: bot_id,
                        kind: BotKind::Owned,
                        owner: Some(BotOwner::User {
                            user_id: owner.to_string(),
                        }),
                        name: "Helper".to_string(),
                        handle: "helper".to_string(),
                        description: None,
                        avatar_url: None,
                        created_by: None,
                        created_at: now,
                        updated_at: now,
                        deleted_at: None,
                        has_agent: true,
                    },
                    instructions: String::new(),
                    harness: "cloud".to_string(),
                    harness_id: None,
                    default_model: None,
                    personal: true,
                    is_default: false,
                    channel_scope: AgentChannelScope::All,
                    channel_ids: Vec::new(),
                    mcp: AgentMcpServers::OwnerConnections,
                    auto_accept_permissions: None,
                    is_coding: false,
                    stopped_reason: None,
                    paused: None,
                },
            }
        }
    }

    impl BotService for FakeBots {
        async fn create_agent(
            &self,
            _: RoxUserIdStr<'static>,
            _: CreateAgentRequest,
        ) -> Result<Agent, BotError> {
            unimplemented!()
        }
        async fn update_agent(
            &self,
            _: RoxUserIdStr<'static>,
            _: BotId,
            _: UpdateAgentRequest,
        ) -> Result<Agent, BotError> {
            unimplemented!()
        }
        async fn manageable_agent(
            &self,
            _: RoxUserIdStr<'static>,
            _: BotId,
        ) -> Result<Agent, BotError> {
            unimplemented!()
        }
        async fn patch_agent(
            &self,
            _: RoxUserIdStr<'static>,
            _: BotId,
            _: PatchAgentRequest,
        ) -> Result<Agent, BotError> {
            unimplemented!()
        }
        async fn list_agents(&self, _: RoxUserIdStr<'static>) -> Result<Vec<Agent>, BotError> {
            unimplemented!()
        }
        async fn create_bot(
            &self,
            _: RoxUserIdStr<'static>,
            _: CreateBotRequest,
        ) -> Result<Bot, BotError> {
            unimplemented!()
        }
        async fn create_channel_scoped_bot(
            &self,
            _: RoxUserIdStr<'static>,
            _: Uuid,
            _: CreateChannelScopedBotRequest,
        ) -> Result<CreateChannelScopedBotResponse, BotError> {
            unimplemented!()
        }
        async fn list_bots(&self, _: RoxUserIdStr<'static>) -> Result<Vec<Bot>, BotError> {
            unimplemented!()
        }
        async fn get_bot(&self, _: RoxUserIdStr<'static>, _: BotId) -> Result<Bot, BotError> {
            unimplemented!()
        }
        async fn get_owner_profiles(&self, _: &[BotId]) -> Result<Vec<BotOwnerProfile>, BotError> {
            unimplemented!()
        }
        async fn get_self(&self, _: BotId) -> Result<Bot, BotError> {
            unimplemented!()
        }
        async fn patch_bot(
            &self,
            _: RoxUserIdStr<'static>,
            _: BotId,
            _: PatchBotRequest,
        ) -> Result<Bot, BotError> {
            unimplemented!()
        }
        async fn delete_bot(&self, _: RoxUserIdStr<'static>, _: BotId) -> Result<(), BotError> {
            unimplemented!()
        }
        async fn add_bot_to_channel(
            &self,
            _: EntityAccessReceipt<MemberParticipantRole>,
            _: BotId,
        ) -> Result<(), BotError> {
            unimplemented!()
        }
        async fn remove_bot_from_channel(
            &self,
            _: RoxUserIdStr<'static>,
            _: Uuid,
            _: BotId,
        ) -> Result<(), BotError> {
            unimplemented!()
        }
        async fn list_bot_channels(
            &self,
            _: BotChannelListCaller,
            _: BotId,
        ) -> Result<Vec<BotChannel>, BotError> {
            unimplemented!()
        }
        async fn list_channel_bots(&self, _: Uuid) -> Result<Vec<ChannelBot>, BotError> {
            unimplemented!()
        }
        async fn create_token(
            &self,
            _: RoxUserIdStr<'static>,
            _: BotId,
            _: CreateBotTokenRequest,
        ) -> Result<CreateBotTokenResponse, BotError> {
            unimplemented!()
        }
        async fn list_tokens(
            &self,
            _: RoxUserIdStr<'static>,
            _: BotId,
        ) -> Result<Vec<BotToken>, BotError> {
            unimplemented!()
        }
        async fn revoke_token(
            &self,
            _: RoxUserIdStr<'static>,
            _: BotId,
            _: Uuid,
        ) -> Result<(), BotError> {
            unimplemented!()
        }
        async fn ensure_bot_in_channel(&self, _: BotId, _: Uuid) -> Result<(), BotError> {
            unimplemented!()
        }
        async fn channel_message_access(
            &self,
            _: BotId,
            _: Uuid,
        ) -> Result<EntityAccessReceipt<messages_core::service::MessageWrite>, BotError> {
            unimplemented!()
        }
        async fn authenticate_token(&self, _: &str) -> Result<AuthenticatedBot, BotError> {
            unimplemented!()
        }
        async fn authenticate_channel_token(
            &self,
            _: Uuid,
            _: &str,
        ) -> Result<AuthenticatedBot, BotError> {
            unimplemented!()
        }
    }

    impl BotChangeGate for FakeBots {
        async fn hold_for_owner(
            &self,
            _: RoxUserIdStr<'static>,
            _: BotCaller,
            _: RequestedChange<'_>,
        ) -> Result<Option<BotProposal>, BotError> {
            Ok(None)
        }
    }

    impl PersonalBotChanges for FakeBots {
        async fn personal_bot(
            &self,
            _: RoxUserIdStr<'static>,
            _: BotId,
        ) -> Result<Agent, BotError> {
            Ok(self.agent.clone())
        }
        async fn edit_personal_bot(
            &self,
            _: RoxUserIdStr<'static>,
            _: BotId,
            _: BotEdit,
            _: Option<&str>,
        ) -> Result<Agent, BotError> {
            unimplemented!()
        }
        async fn join_channel(
            &self,
            _: RoxUserIdStr<'static>,
            _: BotId,
            _: Uuid,
        ) -> Result<(), BotError> {
            unimplemented!()
        }
    }

    struct FakeRepo;

    impl BotLifecycleRepo for FakeRepo {
        async fn pause(
            &self,
            _: BotId,
            by: BotPausedBy,
        ) -> Result<Option<BotPause>, anyhow::Error> {
            Ok(Some(BotPause { at: Utc::now(), by }))
        }
        async fn resume(&self, _: BotId) -> Result<(), anyhow::Error> {
            Ok(())
        }
        async fn deletion(
            &self,
            _: &RoxUserIdStr<'static>,
            _: BotId,
        ) -> Result<Option<BotDeletion>, anyhow::Error> {
            Ok(None)
        }
        async fn unfinished_deletions(
            &self,
            _: DateTime<Utc>,
            _: u16,
        ) -> Result<Vec<BotDeletion>, anyhow::Error> {
            Ok(Vec::new())
        }
        async fn finish_deletion(&self, _: BotId) -> Result<(), anyhow::Error> {
            Ok(())
        }
    }

    struct RecordingRuns {
        stopped: Mutex<Vec<(BotId, RunsToStop)>>,
    }

    #[async_trait::async_trait]
    impl BotRuns for RecordingRuns {
        async fn stop(
            &self,
            _: &RoxUserIdStr<'static>,
            bot_id: BotId,
            runs: RunsToStop,
        ) -> Result<(), anyhow::Error> {
            self.stopped
                .lock()
                .expect("stopped lock")
                .push((bot_id, runs));
            Ok(())
        }
        async fn close_chats(
            &self,
            _: &RoxUserIdStr<'static>,
            _: BotId,
        ) -> Result<(), anyhow::Error> {
            Ok(())
        }
    }

    struct RecordingApprovals {
        cancelled: Mutex<Vec<BotId>>,
        fail: bool,
    }

    #[async_trait::async_trait]
    impl BotActionApprovals for RecordingApprovals {
        async fn cancel_open(&self, bot_id: BotId) -> Result<(), anyhow::Error> {
            self.cancelled.lock().expect("cancelled lock").push(bot_id);
            if self.fail {
                anyhow::bail!("storage unavailable");
            }
            Ok(())
        }
    }

    fn owner_id() -> RoxUserIdStr<'static> {
        RoxUserIdStr::try_from("macro|owner@example.com".to_owned()).expect("valid owner id")
    }

    #[tokio::test]
    async fn owner_pause_cancels_open_action_approvals() {
        let bot_id = BotId::new_from_uuid(Uuid::new_v4());
        let runs = Arc::new(RecordingRuns {
            stopped: Mutex::new(Vec::new()),
        });
        let approvals = Arc::new(RecordingApprovals {
            cancelled: Mutex::new(Vec::new()),
            fail: false,
        });
        let service = BotLifecycleService::new(
            FakeBots::personal(owner_id(), bot_id),
            FakeRepo,
            runs.clone(),
            Arc::new(NoBotRoutines),
            Vec::new(),
        )
        .with_action_approvals(approvals.clone());

        service
            .pause(owner_id(), BotCaller::Owner, bot_id)
            .await
            .expect("owner pause succeeds");

        assert_eq!(
            *runs.stopped.lock().unwrap(),
            vec![(bot_id, RunsToStop::All)]
        );
        assert_eq!(*approvals.cancelled.lock().unwrap(), vec![bot_id]);
    }

    #[tokio::test]
    async fn self_pause_cancels_open_action_approvals_and_keeps_chat_open() {
        let bot_id = BotId::new_from_uuid(Uuid::new_v4());
        let runs = Arc::new(RecordingRuns {
            stopped: Mutex::new(Vec::new()),
        });
        let approvals = Arc::new(RecordingApprovals {
            cancelled: Mutex::new(Vec::new()),
            fail: false,
        });
        let service = BotLifecycleService::new(
            FakeBots::personal(owner_id(), bot_id),
            FakeRepo,
            runs.clone(),
            Arc::new(NoBotRoutines),
            Vec::new(),
        )
        .with_action_approvals(approvals.clone());

        service
            .pause(
                owner_id(),
                BotCaller::Program {
                    bot_id: Some(bot_id),
                },
                bot_id,
            )
            .await
            .expect("self pause succeeds");

        assert_eq!(
            *runs.stopped.lock().unwrap(),
            vec![(bot_id, RunsToStop::Unattended)]
        );
        assert_eq!(*approvals.cancelled.lock().unwrap(), vec![bot_id]);
    }

    #[tokio::test]
    async fn pause_reports_retryable_error_when_approval_cancellation_fails() {
        let bot_id = BotId::new_from_uuid(Uuid::new_v4());
        let runs = Arc::new(RecordingRuns {
            stopped: Mutex::new(Vec::new()),
        });
        let approvals = Arc::new(RecordingApprovals {
            cancelled: Mutex::new(Vec::new()),
            fail: true,
        });
        let service = BotLifecycleService::new(
            FakeBots::personal(owner_id(), bot_id),
            FakeRepo,
            runs,
            Arc::new(NoBotRoutines),
            Vec::new(),
        )
        .with_action_approvals(approvals.clone());

        let err = service
            .pause(owner_id(), BotCaller::Owner, bot_id)
            .await
            .expect_err("pause should report unfinished approval withdrawal");

        assert!(matches!(err, BotError::Unavailable(_)));
        assert_eq!(*approvals.cancelled.lock().unwrap(), vec![bot_id]);
    }
}
