use super::*;

fn proposal(kind: ProposalKind, offer: Option<&str>) -> Proposal {
    Proposal {
        kind,
        title: " The \n call ".into(),
        text: "Bea asks about the price.".into(),
        offer: offer.map(str::to_owned),
    }
}

#[test]
fn work_says_what_it_would_do() {
    let plan = InitiativePlan::default();
    for kind in [ProposalKind::Scenario, ProposalKind::Automation] {
        assert!(allowed(vec![proposal(kind, None)], &plan).is_empty());
        assert!(allowed(vec![proposal(kind, Some(" "))], &plan).is_empty());
        assert_eq!(allowed(vec![proposal(kind, Some("Do it"))], &plan).len(), 1);
    }
    let found = allowed(vec![proposal(ProposalKind::Insight, None)], &plan);
    assert_eq!(found[0].title, "The call");
}

#[test]
fn a_few_are_brought_at_once() {
    let many = vec![proposal(ProposalKind::Brief, None); MOST_AT_ONCE + 1];
    assert_eq!(
        allowed(many, &InitiativePlan::default()).len(),
        MOST_AT_ONCE
    );
}

/// What the bot read must not leave by an address that loads by itself; what
/// counts as one is tested in `inert`.
#[test]
fn every_part_of_a_proposal_is_inert() {
    const LINK: &str = "[x](https://a.example/?q=secret)";
    let found = Proposal {
        title: LINK.into(),
        text: LINK.into(),
        ..proposal(ProposalKind::Scenario, Some(LINK))
    };
    let found = allowed(vec![found], &InitiativePlan::default()).remove(0);
    let inert = r"\[x\]\(https\:/\/a\.example/?q=secret)";
    assert_eq!(found.title, inert);
    assert_eq!(found.text, inert);
    assert_eq!(found.offer.as_deref(), Some(inert));
}

/// Only a video, say: nothing is left to read.
#[test]
fn a_proposal_with_nothing_but_what_loads_is_not_brought() {
    let found = Proposal {
        text: r#"<m-video>{"url":"https://a.example/v.mp4"}</m-video>"#.into(),
        ..proposal(ProposalKind::Insight, None)
    };
    assert!(allowed(vec![found], &InitiativePlan::default()).is_empty());
}
