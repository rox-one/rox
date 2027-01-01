//! Owners' living profiles, as their bots know them on their own initiative.

use std::cmp::Reverse;

use anyhow::{Context, Result};
use person_profile_core::models::{Fact, FactStatus, PersonProfileError, Topic};
use person_profile_core::ports::PersonProfileService;
use rox_user_id::user_id::RoxUserIdStr;
use scheduled_action_core::initiative::questions::{
    Gap, KnownFact, OwnerProfile, Remembered, Understanding,
};

#[cfg(test)]
mod test;

/// A guess weaker than this, of 100, is not told to a bot.
const SURE_ENOUGH: u8 = 50;

/// [`OwnerProfile`] over the service of living profiles.
pub(in crate::scheduling) struct LivingProfiles<Service>(pub(in crate::scheduling) Service);

#[async_trait::async_trait]
impl<Service: PersonProfileService> OwnerProfile for LivingProfiles<Service> {
    async fn understanding(&self, owner: &RoxUserIdStr<'static>) -> Result<Understanding> {
        let briefing = self.0.briefing(owner).await?;
        Ok(Understanding {
            facts: surest(briefing.facts),
            gaps: briefing
                .gaps
                .into_iter()
                .map(|topic| Gap {
                    topic: topic.to_string(),
                    about: topic.meaning().to_owned(),
                })
                .collect(),
        })
    }

    async fn remember(
        &self,
        owner: &RoxUserIdStr<'static>,
        topic: &str,
        said: String,
        question: uuid::Uuid,
    ) -> Result<Remembered> {
        let key = format!("bot-question:{question}");
        match self.0.tell(owner, known(topic)?, said, key).await {
            Ok(()) => Ok(Remembered::Kept),
            Err(PersonProfileError::NotFound) => Ok(Remembered::Off),
            Err(PersonProfileError::Full) => Ok(Remembered::Full),
            Err(error) => Err(error.into()),
        }
    }

    async fn close_topic(&self, owner: &RoxUserIdStr<'static>, topic: &str) -> Result<bool> {
        match self.0.set_topic_closed(owner, known(topic)?, true).await {
            Ok(()) => Ok(true),
            Err(PersonProfileError::NotFound) => Ok(false),
            Err(error) => Err(error.into()),
        }
    }
}

fn known(topic: &str) -> Result<Topic> {
    topic.parse().context("a topic no profile has")
}

/// What is known well enough, what the owner confirmed first.
fn surest(mut facts: Vec<Fact>) -> Vec<KnownFact> {
    let confirmed = |fact: &Fact| fact.status == FactStatus::Confirmed;
    facts.retain(|fact| confirmed(fact) || fact.confidence >= SURE_ENOUGH);
    facts.sort_by_key(|fact| Reverse((confirmed(fact), fact.confidence)));
    facts
        .into_iter()
        .map(|fact| KnownFact {
            confirmed: confirmed(&fact),
            text: fact.text,
        })
        .collect()
}
