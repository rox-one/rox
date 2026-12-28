use chrono::{DateTime, Utc};

use super::{NotStoredPrecision, StoredTime};

fn at(seconds: i64, nanos: u32) -> DateTime<Utc> {
    DateTime::from_timestamp(seconds, nanos).unwrap()
}

#[test]
fn a_clock_reading_loses_only_what_the_database_drops() {
    let stored = StoredTime::floor(at(1_800_000_000, 123_456_789));
    assert_eq!(stored.get(), at(1_800_000_000, 123_456_000));
    assert_eq!(StoredTime::floor(stored.get()), stored);
}

#[test]
fn a_time_before_1970_goes_down_too() {
    assert_eq!(
        StoredTime::floor(at(-1, 999_999_999)).get(),
        at(-1, 999_999_000)
    );
}

#[test]
fn a_leap_second_becomes_the_second_after_it() {
    // 2016-12-31T23:59:60.5Z
    let leap = at(1_483_228_799, 1_500_000_000);
    assert_eq!(
        StoredTime::floor(leap).get(),
        at(1_483_228_800, 500_000_000)
    );
    assert_eq!(StoredTime::try_from(leap), Err(NotStoredPrecision));
}

#[test]
fn both_ends_of_the_range_have_a_stored_time() {
    assert_eq!(
        StoredTime::floor(DateTime::<Utc>::MIN_UTC).get(),
        DateTime::<Utc>::MIN_UTC
    );
    assert!(StoredTime::floor(DateTime::<Utc>::MAX_UTC).get() < DateTime::<Utc>::MAX_UTC);
}

#[test]
fn an_exact_time_is_kept_and_a_finer_one_refused() {
    let exact = at(1_800_000_000, 123_456_000);
    assert_eq!(StoredTime::try_from(exact).map(StoredTime::get), Ok(exact));
    assert_eq!(
        StoredTime::try_from(at(1_800_000_000, 123_456_001)),
        Err(NotStoredPrecision)
    );
}

#[test]
fn json_is_that_of_the_plain_time_and_refuses_a_finer_one() {
    let exact = at(1_800_000_000, 123_456_000);
    let json = serde_json::to_string(&StoredTime::floor(exact)).unwrap();
    assert_eq!(json, serde_json::to_string(&exact).unwrap());
    assert_eq!(
        serde_json::from_str::<StoredTime>(&json).unwrap().get(),
        exact
    );
    assert!(serde_json::from_str::<StoredTime>("\"2027-01-15T08:00:00.1234567Z\"").is_err());
}
