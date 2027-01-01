//! A bot's proposals as its message to its owner.

use scheduled_action_core::initiative::Occasion;
use scheduled_action_core::initiative::proposals::Proposal;
use scheduled_action_core::initiative::questions::Question;
use scheduled_action_core::initiative::settings::ProposalKind;

use crate::scheduling::readers::Wording;

#[cfg(test)]
mod test;

/// `proposals` as one message, numbered when there are several, so that the
/// owner can answer with a number.
pub(super) fn message(proposals: &[Proposal], occasion: Occasion, wording: Wording) -> String {
    let several = proposals.len() > 1;
    let mut parts: Vec<String> = proposals
        .iter()
        .enumerate()
        .map(|(index, proposal)| {
            let number = if several {
                format!("{}. ", index + 1)
            } else {
                String::new()
            };
            let Proposal {
                kind, title, text, ..
            } = proposal;
            let mut part = format!("**{number}{}: {title}**\n\n{text}", label(*kind, wording));
            if let Some(offer) = &proposal.offer {
                part.push_str("\n\n→ ");
                part.push_str(offer);
            }
            part
        })
        .collect();
    if occasion == Occasion::Returned {
        let reminder = match wording {
            Wording::English => "You asked me to come back to this later.",
            Wording::Russian => "Вы просили вернуться к этому позже.",
        };
        parts.insert(0, reminder.to_owned());
    }
    if proposals.iter().any(|proposal| proposal.offer.is_some()) {
        let ending = match (wording, several) {
            (Wording::English, true) => {
                "Answer with a number and I'll do it. Nothing happens until you say so."
            }
            (Wording::English, false) => {
                "Say yes and I'll do it. Nothing happens until you say so."
            }
            (Wording::Russian, true) => {
                "Ответьте номером, и я сделаю. Без вашего ответа ничего не произойдёт."
            }
            (Wording::Russian, false) => {
                "Ответьте «да», и я сделаю. Без вашего ответа ничего не произойдёт."
            }
        };
        parts.push(ending.to_owned());
    }
    parts.join("\n\n")
}

/// `question` as a message. The answers stand under it, where the app shows
/// them.
pub(super) fn question(question: &Question, wording: Wording) -> String {
    let [text, reason] = question.shown();
    let ending = match wording {
        Wording::English => {
            "Choose an answer below or write your own there. I'll keep it in Twin, which \
             only you see."
        }
        Wording::Russian => {
            "Выберите ответ под сообщением или напишите там свой. Я сохраню его в разделе \
             «Двойник», который видите только вы."
        }
    };
    format!("**{text}**\n\n{reason}\n\n{ending}")
}

const fn label(kind: ProposalKind, wording: Wording) -> &'static str {
    let (english, russian) = match kind {
        ProposalKind::Scenario => ("Scenario", "Сценарий"),
        ProposalKind::Automation => ("Automation", "Автоматизация"),
        ProposalKind::Collection => ("Collection", "Подборка"),
        ProposalKind::Brief => ("Brief", "Бриф"),
        ProposalKind::Insight => ("Insight", "Инсайт"),
    };
    match wording {
        Wording::English => english,
        Wording::Russian => russian,
    }
}
