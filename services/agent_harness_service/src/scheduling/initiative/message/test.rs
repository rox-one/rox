use super::*;

fn proposal(kind: ProposalKind, title: &str, offer: Option<&str>) -> Proposal {
    Proposal {
        kind,
        title: title.into(),
        text: "Bea asked twice.".into(),
        offer: offer.map(str::to_owned),
    }
}

#[test]
fn several_are_numbered_and_ask_for_a_number() {
    let found = [
        proposal(ProposalKind::Scenario, "Answer Bea", Some("Write a draft.")),
        proposal(ProposalKind::Insight, "A gap", None),
    ];
    assert_eq!(
        message(&found, Occasion::Found, Wording::English),
        "**1. Scenario: Answer Bea**\n\nBea asked twice.\n\n→ Write a draft.\n\n\
         **2. Insight: A gap**\n\nBea asked twice.\n\n\
         Answer with a number and I'll do it. Nothing happens until you say so."
    );
}

#[test]
fn one_asks_for_a_yes_only_when_there_is_something_to_do() {
    let work = [proposal(
        ProposalKind::Automation,
        "Отчёт",
        Some("Писать его."),
    )];
    assert_eq!(
        message(&work, Occasion::Found, Wording::Russian),
        "**Автоматизация: Отчёт**\n\nBea asked twice.\n\n→ Писать его.\n\n\
         Ответьте «да», и я сделаю. Без вашего ответа ничего не произойдёт."
    );
    let brief = [proposal(ProposalKind::Brief, "The call", None)];
    assert_eq!(
        message(&brief, Occasion::Found, Wording::English),
        "**Brief: The call**\n\nBea asked twice."
    );
    assert_eq!(
        message(&brief, Occasion::Returned, Wording::English),
        "You asked me to come back to this later.\n\n**Brief: The call**\n\nBea asked twice."
    );
}

#[test]
fn a_question_says_why_it_is_asked_and_who_sees_the_answer() {
    let asked = Question {
        topic: "goals_week".into(),
        text: "What matters most this week?".into(),
        reason: "You moved two meetings.".into(),
        options: vec!["The launch".into(), "Hiring".into()],
    };
    assert_eq!(
        question(&asked, Wording::English),
        "**What matters most this week?**\n\nYou moved two meetings.\n\n\
         Choose an answer below or write your own there. I'll keep it in Twin, which \
         only you see."
    );
    assert!(question(&asked, Wording::Russian).contains("который видите только вы"));
}
