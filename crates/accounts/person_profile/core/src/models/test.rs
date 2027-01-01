use std::collections::BTreeSet;

use strum::IntoEnumIterator;

use super::*;

/// The stored form of an enum must be the one clients send and read.
fn assert_same_names<T>()
where
    T: IntoEnumIterator + AsRef<str> + Serialize,
{
    for value in T::iter() {
        let sent = serde_json::to_value(&value).unwrap();
        assert_eq!(sent, serde_json::json!(value.as_ref()));
    }
}

#[test]
fn stored_names_match_the_ones_clients_see() {
    assert_same_names::<Area>();
    assert_same_names::<Topic>();
    assert_same_names::<Source>();
}

#[test]
fn every_area_has_topics_and_every_topic_a_meaning() {
    let areas: BTreeSet<Area> = Topic::iter().map(Topic::area).collect();

    assert_eq!(areas.len(), Area::iter().count());
    assert!(Topic::iter().all(|topic| !topic.meaning().is_empty()));
}
