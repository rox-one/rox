use chrono::DateTime;
use scheduled_action_core::initiative::settings::InitiativePlan;

use super::super::test::bot;
use super::*;

fn mail(id: usize) -> Signal {
    Signal {
        kind: SignalKind::Mail,
        entity_type: "email_thread".into(),
        entity_id: format!("thread-{id}"),
        first_at: DateTime::UNIX_EPOCH,
        at: DateTime::UNIX_EPOCH,
    }
}

#[test]
fn a_bot_is_asked_only_for_what_its_owner_allows() {
    let bot = InitiativeBot {
        plan: InitiativePlan {
            kinds: vec![ProposalKind::Brief],
            ..InitiativePlan::default()
        },
        ..bot()
    };
    let asked = request(&bot, &Look::Scheduled, &[], &[], Wording::Russian);
    assert!(asked.contains("\n- brief: "));
    for other in ["scenario", "automation", "collection", "insight"] {
        assert!(!asked.contains(&format!("\n- {other}: ")), "{other}");
    }
    assert!(asked.ends_with("Write the proposals in Russian."));
}

#[test]
fn it_is_told_what_happened_and_no_endless_list() {
    let signals: Vec<_> = (0..MOST_EVENTS + 5).map(mail).collect();
    let asked = request(&bot(), &Look::Events(signals), &[], &[], Wording::English);
    assert!(asked.contains("- mail arrived: email_thread thread-0\n"));
    assert!(!asked.contains(&format!("thread-{MOST_EVENTS}\n")));
    assert!(asked.contains("and 5 more"));
}

#[test]
fn it_is_told_its_notes_and_what_it_brought_before() {
    let again = InitiativeBot {
        recent_proposals: vec!["Answer Bea".into(), "Answer Cy".into()],
        ..bot()
    };
    let notes = ["No more collections".to_owned()];
    let asked = request(&again, &Look::Scheduled, &notes, &[], Wording::English);
    assert!(asked.contains("<notes>\nNo more collections\n</notes>"));
    assert!(asked.contains("<before>\nAnswer Bea\n---\nAnswer Cy\n</before>"));
    let first = request(&bot(), &Look::Scheduled, &[], &[], Wording::English);
    assert!(!first.contains("<notes>") && !first.contains("<before>"));
}

#[test]
fn proposals_are_read_from_the_last_tags() {
    let output = r#"I put them in <proposals></proposals> tags.
<proposals>
<proposal kind="brief">
<title>The call</title>
<text>Bea asks about <m-document-mention>{"documentId":"1"}</m-document-mention>.
Two lines.</text>
</proposal>
<proposal kind="automation">
<title>Weekly report</title>
<text>You wrote it three times.</text>
<offer>Write it every Friday.</offer>
</proposal>
</proposals>"#;
    let brief = Proposal {
        kind: ProposalKind::Brief,
        title: "The call".into(),
        text: "Bea asks about <m-document-mention>{\"documentId\":\"1\"}</m-document-mention>.\n\
               Two lines."
            .into(),
        offer: None,
    };
    let automation = Proposal {
        kind: ProposalKind::Automation,
        title: "Weekly report".into(),
        text: "You wrote it three times.".into(),
        offer: Some("Write it every Friday.".into()),
    };
    assert_eq!(proposals(output).unwrap(), [brief, automation]);
}

#[test]
fn an_answer_that_is_not_for_the_owner_is_no_proposal() {
    assert!(proposals("<proposals> \n</proposals>").unwrap().is_empty());
    for unusable in [
        "I could not finish",
        "<proposals><proposal kind=\"brief\"><title>Cut",
        "<proposals>1. Answer Bea.</proposals>",
    ] {
        assert!(proposals(unusable).is_err(), "{unusable}");
    }
}

#[test]
fn one_badly_written_proposal_does_not_lose_the_others() {
    let output = "<proposals>\
        <proposal kind=\"surprise\"><title>A</title><text>a</text></proposal>\
        <proposal kind=\"brief\"><title>B</title></proposal>\
        <proposal kind=\"insight\"><title>C</title><text>c</text></proposal>\
        </proposals>";
    let found = proposals(output).unwrap();
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].title, "C");
}

#[test]
fn it_is_told_what_its_owner_refused() {
    let refusal = |title: &str, similar| Refusal {
        id: uuid::Uuid::nil(),
        kind: ProposalKind::Collection,
        title: title.into(),
        similar,
    };
    let refused = [refusal("Links", true), refusal("Invoices", false)];
    let asked = request(&bot(), &Look::Scheduled, &[], &refused, Wording::English);
    assert!(asked.ends_with(
        "<refused>\n- collection: Links, and anything like it\n- collection: Invoices\n</refused>"
    ));
    let none = request(&bot(), &Look::Scheduled, &[], &[], Wording::English);
    assert!(!none.contains("<refused>"));
}

#[test]
fn silence_is_explained_only_when_nothing_is_brought() {
    let silent = "<proposals></proposals>\n<silence>\nTwo letters, both answered.\n</silence>";
    let silent = written(silent).unwrap();
    assert!(silent.proposals.is_empty());
    assert_eq!(
        silent.silence.as_deref(),
        Some("Two letters, both answered.")
    );
    assert_eq!(
        written("<proposals></proposals>").unwrap(),
        Written::default()
    );
    let both = "<proposals><proposal kind=\"insight\"><title>C</title><text>c</text></proposal>\
                </proposals><silence>None</silence>";
    assert_eq!(written(both).unwrap().silence, None);
}
