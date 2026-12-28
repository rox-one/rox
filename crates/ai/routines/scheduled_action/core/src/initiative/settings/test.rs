use serde_json::json;

use super::*;

fn change(change: serde_json::Value) -> Result<InitiativePlan, PlanError> {
    let change: InitiativeChange = serde_json::from_value(change).unwrap();
    change.applied_to(InitiativePlan::default())
}

#[test]
fn what_a_change_leaves_out_stays() {
    let same = change(json!({"enabled": true})).unwrap();
    assert_eq!(same, InitiativePlan::default());
    let some = change(json!({
        "enabled": true, "fromHour": 7, "kinds": ["insight", "brief", "insight"],
    }))
    .unwrap();
    let expected = InitiativePlan {
        from_hour: 7,
        kinds: vec![ProposalKind::Brief, ProposalKind::Insight],
        ..InitiativePlan::default()
    };
    assert_eq!(some, expected);
}

#[test]
fn a_plan_that_makes_no_sense_is_refused() {
    for (refused, why) in [
        (
            json!({"onSchedule": false, "onEvents": false}),
            PlanError::NeverLooks,
        ),
        (json!({"kinds": []}), PlanError::NoKinds),
        (json!({"fromHour": 19}), PlanError::Hours),
        (json!({"untilHour": 25}), PlanError::Hours),
        (json!({"eventLooksADay": 0}), PlanError::EventLooks),
        (json!({"eventLooksADay": 11}), PlanError::EventLooks),
    ] {
        let mut asked = json!({"enabled": true});
        let more = refused.as_object().unwrap().clone();
        asked.as_object_mut().unwrap().extend(more);
        assert_eq!(change(asked), Err(why), "{refused}");
    }
    assert!(change(json!({"enabled": true, "fromHour": 0, "untilHour": 24})).is_ok());
}

#[test]
fn only_a_change_of_the_plan_counts_as_one() {
    assert!(!InitiativeChange::turned(true).changes_plan());
    assert!(!InitiativeChange::turned(false).changes_plan());
    let weekends = InitiativeChange {
        weekends: Some(false),
        ..InitiativeChange::turned(false)
    };
    assert!(weekends.changes_plan());
}

#[test]
fn a_typo_in_a_change_is_refused() {
    let typo = json!({"enabled": true, "onEvent": false});
    assert!(serde_json::from_value::<InitiativeChange>(typo).is_err());
}
