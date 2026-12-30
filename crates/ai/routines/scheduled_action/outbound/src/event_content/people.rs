//! The people an event's content names, as others see them.

use std::collections::{BTreeSet, HashMap};

use channel_sender::ChannelSender;
use properties_types::service::property_value::PropertyValue;
use rox_user_id::{email::ReadEmailParts, user_id::RoxUserIdStr};
use trigger_context::ContextPerson;

use super::EventContent;

/// People by id, read before the content is told to anyone.
#[derive(Default)]
pub(super) struct People(HashMap<String, ContextPerson>);

impl People {
    pub(super) fn new(people: Vec<ContextPerson>) -> Self {
        Self(
            people
                .into_iter()
                .map(|person| (person.id.clone(), person))
                .collect(),
        )
    }

    /// A user or bot named only by its id. A user nobody could look up goes by
    /// what is before the `@`: the rest may be the address they sign in with.
    pub(super) fn person(&self, id: &str) -> ContextPerson {
        if let Some(person) = self.0.get(id) {
            return person.clone();
        }
        ContextPerson {
            id: id.to_owned(),
            name: user(id).map_or_else(
                || id.to_owned(),
                |user| user.email_part().local_part().to_owned(),
            ),
            email: None,
        }
    }

    /// One string for a person, the same wherever the content names them, so
    /// conditions and code can compare a sender with the routine's owner.
    pub(super) fn label(&self, id: &str) -> String {
        label(self.person(id))
    }
}

/// The address others are shown, which nobody shares; else the name.
pub(super) fn label(person: ContextPerson) -> String {
    person.email.unwrap_or(person.name)
}

fn user(id: &str) -> Option<RoxUserIdStr<'_>> {
    ChannelSender::parse_from_str(id)
        .ok()
        .and_then(|sender| sender.into_user())
}

/// The users `content` names by their ids, each once.
pub(super) fn named_in(content: &EventContent) -> BTreeSet<String> {
    let ids: Vec<&str> = match content {
        EventContent::Email(_) | EventContent::Github(_) => Vec::new(),
        EventContent::Channel { message, .. } => message
            .iter()
            .flat_map(|message| {
                let thread = message
                    .thread
                    .iter()
                    .flat_map(|thread| std::iter::once(&thread.root).chain(&thread.replies));
                std::iter::once(&message.message).chain(thread)
            })
            .map(|message| message.sender_id.as_ref())
            .collect(),
        EventContent::Document { properties, .. } => properties
            .iter()
            .filter_map(|property| match &property.value {
                Some(PropertyValue::EntityRef(references)) => Some(references),
                _ => None,
            })
            .flatten()
            .map(|reference| reference.entity_id.as_str())
            .collect(),
        EventContent::Call(record) => record
            .iter()
            .flat_map(|record| {
                let participants = record.participants.iter().map(|it| it.user_id.as_str());
                let speakers = record.transcript.iter().map(|it| it.speaker_id.as_str());
                std::iter::once(record.created_by.as_str())
                    .chain(participants)
                    .chain(speakers)
            })
            .collect(),
    };
    ids.into_iter()
        .filter(|id| user(id).is_some())
        .map(str::to_owned)
        .collect()
}
