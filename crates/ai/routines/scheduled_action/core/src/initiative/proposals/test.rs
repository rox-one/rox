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

/// What the bot read must not leave by an address that loads by itself.
#[test]
fn nothing_in_a_proposal_loads_by_itself() {
    let found = Proposal {
        title: "![t](https://a.example/?t)".into(),
        text: "See ![x](https://a.example/?q=secret) <IMG src=x> <img src=y>\0".into(),
        ..proposal(ProposalKind::Scenario, Some("![o](https://a.example)"))
    };
    let found = allowed(vec![found], &InitiativePlan::default()).remove(0);
    assert_eq!(found.title, "[t](https://a.example/?t)");
    assert_eq!(
        found.text,
        "See [x](https://a.example/?q=secret) &lt;IMG src=x> &lt;img src=y>"
    );
    assert_eq!(found.offer.as_deref(), Some("[o](https://a.example)"));
}
