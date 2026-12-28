use chrono::TimeZone;
use rox_user_id::cowlike::CowLike;

use super::*;

fn at(day: u32, hour: u32) -> DateTime<Utc> {
    Utc.with_ymd_and_hms(2026, 12, day, hour, 0, 0).unwrap()
}

fn used(calls: u64, input_tokens: u64) -> Consumption {
    Consumption {
        calls,
        input_tokens,
        ..Consumption::default()
    }
}

fn step(start: DateTime<Utc>, used: Consumption) -> RecentAmount {
    RecentAmount {
        slice: RecentSlice::Step(start),
        used,
    }
}

fn resource(model: &str, used: Consumption) -> RecentAmount {
    RecentAmount {
        slice: RecentSlice::Resource(ConsumedResource {
            feature: "chat".to_owned(),
            model: model.to_owned(),
        }),
        used,
    }
}

#[test]
fn a_window_ends_now_and_a_day_is_split_by_hour() {
    let now = at(28, 9);
    for (window, since, step) in [
        (RecentWindow::Day, at(27, 9), RecentStep::Hour),
        (RecentWindow::Week, at(21, 9), RecentStep::Day),
        (
            RecentWindow::Month,
            now - TimeDelta::days(30),
            RecentStep::Day,
        ),
    ] {
        let period = RecentPeriod::new(window, now);
        assert_eq!((period.since(), period.until()), (since, now));
        assert_eq!(window.step(), step);
    }
}

#[test]
fn steps_and_resources_add_up_to_the_total() {
    let breakdown = RecentBreakdown::new(vec![
        step(at(2, 0), used(1, 5)),
        resource("rare", used(1, 5)),
        resource("frequent", used(2, 10)),
        step(at(1, 0), used(2, 10)),
    ]);

    assert_eq!(breakdown.total, used(3, 15));
    let starts: Vec<_> = breakdown.steps.iter().map(|it| it.start).collect();
    assert_eq!(starts, [at(1, 0), at(2, 0)]);
    let models: Vec<_> = breakdown
        .resources
        .iter()
        .map(|it| it.resource.model.as_str())
        .collect();
    assert_eq!(models, ["frequent", "rare"]);
}

#[test]
fn whoever_used_the_most_tokens_comes_first() {
    let member = |id: &str, tokens| MemberRecentConsumption {
        user_id: RoxUserIdStr::parse_from_str(id)
            .expect("valid user id")
            .into_owned(),
        seat: MemberSeat::Current,
        used: used(1, tokens),
    };
    let report = TeamRecentConsumption::new(
        RecentPeriod::new(RecentWindow::Week, at(28, 9)),
        TeamRecentRows {
            members: vec![
                member("macro|c@example.com", 1),
                member("macro|b@example.com", 1),
                member("macro|a@example.com", 7),
            ],
            ..TeamRecentRows::default()
        },
    );

    let ids: Vec<_> = report
        .members
        .iter()
        .map(|it| it.user_id.as_ref())
        .collect();
    assert_eq!(
        ids,
        [
            "macro|a@example.com",
            "macro|b@example.com",
            "macro|c@example.com"
        ]
    );
}
