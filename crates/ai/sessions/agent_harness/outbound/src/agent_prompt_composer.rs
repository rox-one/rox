//! Compose trigger context for every harness.

use agent_session_core::model::SessionBot;
use channel_sender::ChannelSender;
use chrono::{DateTime, Utc};
use lexical_client::LexicalClient;
use lexical_client::parse_markdown::{
    AgentContextAgent, AgentContextCurrentTime, AgentContextPeople, AgentContextPerson,
};
use rox_user_id::email::ReadEmailParts;
use rox_user_id::user_id::RoxUserIdStr;
use trigger_context::TriggerContext;

use agent_harness_core::error::{HarnessError, Result};
use agent_harness_core::model::{CurrentTime, PromptPeople};
use agent_harness_core::ports::{AgentPromptComposer, PeopleNames, UserTimeZones};

/// Lexical-service-backed agent prompt composer. Every prompt states the
/// current time in its reader's time zone.
pub struct LexicalAgentPromptComposer<TimeZones, Names> {
    lexical: LexicalClient,
    time_zones: TimeZones,
    names: Names,
    clock: fn() -> DateTime<Utc>,
}

impl<TimeZones, Names> LexicalAgentPromptComposer<TimeZones, Names> {
    /// Build a composer backed by `lexical`, `time_zones` and `names`.
    pub fn new(lexical: LexicalClient, time_zones: TimeZones, names: Names) -> Self {
        Self {
            lexical,
            time_zones,
            names,
            clock: Utc::now,
        }
    }

    /// Read the current time from `clock` instead of the system clock.
    pub fn with_clock(self, clock: fn() -> DateTime<Utc>) -> Self {
        Self { clock, ..self }
    }
}

impl<TimeZones: UserTimeZones, Names: PeopleNames> LexicalAgentPromptComposer<TimeZones, Names> {
    /// `user`'s shown name, or what is before the `@` in their id.
    async fn name(&self, user: &RoxUserIdStr<'static>) -> String {
        self.names
            .shown_name(user)
            .await
            .unwrap_or_else(|| user.email_part().local_part().to_owned())
    }
}

impl<TimeZones: UserTimeZones, Names: PeopleNames> AgentPromptComposer
    for LexicalAgentPromptComposer<TimeZones, Names>
{
    async fn compose(
        &self,
        prompt_markdown: &str,
        instructions: Option<&str>,
        agent: Option<&SessionBot>,
        people: Option<&PromptPeople>,
        trigger: Option<&TriggerContext>,
    ) -> Result<String> {
        // The reply is read by whoever sent the prompt, else by the owner.
        let reader = people.map(|people| people.sender.as_ref().unwrap_or(&people.owner));
        let time_zone = match reader {
            Some(reader) => self.time_zones.time_zone(reader).await,
            None => None,
        };
        let now = CurrentTime::new((self.clock)(), time_zone.as_deref());
        let current_time = AgentContextCurrentTime {
            iso: &now.iso,
            local: &now.local,
            time_zone: now.time_zone.as_deref(),
        };
        let agent_id = agent.map(|agent| String::from(ChannelSender::new_from_bot(agent.id)));
        let agent = agent
            .zip(agent_id.as_deref())
            .map(|(agent, id)| AgentContextAgent {
                id,
                name: &agent.name,
                handle: &agent.handle,
            });
        let names = match people {
            Some(PromptPeople { owner, sender }) => {
                let owner_name = self.name(owner).await;
                let sender_name = match sender {
                    Some(sender) if sender == owner => Some(owner_name.clone()),
                    Some(sender) => Some(self.name(sender).await),
                    None => None,
                };
                Some((owner_name, sender_name))
            }
            None => None,
        };
        let people =
            people
                .zip(names.as_ref())
                .map(|(people, (owner, sender))| AgentContextPeople {
                    owner: person(&people.owner, owner),
                    sender: people
                        .sender
                        .as_ref()
                        .zip(sender.as_deref())
                        .map(|(user, name)| person(user, name)),
                });
        self.lexical
            .compose_agent_context(
                prompt_markdown,
                instructions,
                agent.as_ref(),
                people.as_ref(),
                Some(&current_time),
                trigger,
            )
            .await
            .map_err(|error| HarnessError::PromptComposition(rootcause::report!(error).into()))
    }
}

/// A user as the context names them, the way message authors are.
fn person<'a>(user: &'a RoxUserIdStr<'static>, name: &'a str) -> AgentContextPerson<'a> {
    AgentContextPerson {
        id: user.as_ref(),
        name,
    }
}

#[cfg(test)]
mod test;
