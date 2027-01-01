use super::*;

/// `local` in New York.
fn new_york(local: &str) -> DateTime<Tz> {
    let local: chrono::NaiveDateTime = local.parse().unwrap();
    chrono_tz::America::New_York
        .from_local_datetime(&local)
        .unwrap()
}

fn returns(now: &str, later: Later) -> String {
    let at = returns_at(&InitiativePlan::default(), new_york(now), later);
    at.with_timezone(&chrono_tz::America::New_York)
        .format("%a %d %H:%M")
        .to_string()
}

#[test]
fn what_is_put_off_comes_back_when_the_bot_may_write() {
    for (now, later, expected) in [
        ("2026-09-22T10:30:00", Later::TwoHours, "Tue 22 12:30"),
        // Past the last hour, before the first, and over a weekend.
        ("2026-09-22T17:30:00", Later::TwoHours, "Wed 23 09:00"),
        ("2026-09-22T05:00:00", Later::TwoHours, "Tue 22 09:00"),
        ("2026-09-25T18:00:00", Later::TwoHours, "Mon 28 09:00"),
        ("2026-09-22T10:30:00", Later::Tomorrow, "Wed 23 09:00"),
        ("2026-09-25T10:30:00", Later::Tomorrow, "Mon 28 09:00"),
        ("2026-09-22T10:30:00", Later::Monday, "Mon 28 09:00"),
        ("2026-09-28T08:00:00", Later::Monday, "Mon 05 09:00"),
    ] {
        assert_eq!(returns(now, later), expected, "{now} {later:?}");
    }
}

#[test]
fn a_day_whose_first_hour_is_skipped_starts_an_hour_later() {
    // Clocks go from 2:00 to 3:00 on Sunday, 8 March 2026.
    let plan = InitiativePlan {
        from_hour: 2,
        weekends: true,
        ..InitiativePlan::default()
    };
    let at = returns_at(&plan, new_york("2026-03-07T12:00:00"), Later::Tomorrow);
    assert_eq!(at, new_york("2026-03-08T03:00:00"));
}

#[test]
fn silence_is_explained_in_one_short_line() {
    assert_eq!(silence(None), None);
    assert_eq!(silence(Some(" \n".into())), None);
    let long = silence(Some("слово ".repeat(100))).unwrap();
    assert_eq!(long.chars().count(), LONGEST_SILENCE + 1);
    let odd = silence(Some("Two\0\nletters".into()));
    assert_eq!(odd.as_deref(), Some("Two letters"));
}
