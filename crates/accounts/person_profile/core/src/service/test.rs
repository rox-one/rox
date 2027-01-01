use std::sync::Mutex;

use chrono::{DateTime, Duration};
use rox_user_id::cowlike::CowLike;

use super::*;
use crate::models::{Area, FactStatus, Prediction, Settings};

#[derive(Default)]
struct FakeRepo {
    settings: Option<Settings>,
    facts: Facts,
    started: Mutex<Vec<Start>>,
    told: Mutex<Vec<Told>>,
    confirmed: Mutex<Vec<Option<String>>>,
    tell_outcome: Option<TellOutcome>,
}

impl PersonProfileRepo for FakeRepo {
    type Err = std::io::Error;

    async fn settings(&self, _: &RoxUserIdStr<'_>) -> Result<Option<Settings>, Self::Err> {
        Ok(self.settings.clone())
    }

    async fn start(&self, _: &RoxUserIdStr<'_>, start: &Start) -> Result<(), Self::Err> {
        self.started.lock().unwrap().push(start.clone());
        Ok(())
    }

    async fn stop(&self, _: &RoxUserIdStr<'_>) -> Result<(), Self::Err> {
        Ok(())
    }

    async fn facts(&self, _: &RoxUserIdStr<'_>) -> Result<Facts, Self::Err> {
        Ok(self.facts.clone())
    }

    async fn predictions(
        &self,
        _: &RoxUserIdStr<'_>,
        _: DateTime<Utc>,
    ) -> Result<Vec<Prediction>, Self::Err> {
        Ok(Vec::new())
    }

    async fn fact(&self, _: &RoxUserIdStr<'_>, _: Uuid) -> Result<Option<FactDetail>, Self::Err> {
        Ok(None)
    }

    async fn confirm(
        &self,
        _: &RoxUserIdStr<'_>,
        _: Uuid,
        text: Option<&str>,
    ) -> Result<bool, Self::Err> {
        self.confirmed
            .lock()
            .unwrap()
            .push(text.map(ToString::to_string));
        Ok(false)
    }

    async fn tell(&self, _: &RoxUserIdStr<'_>, told: &Told) -> Result<TellOutcome, Self::Err> {
        self.told.lock().unwrap().push(told.clone());
        Ok(self.tell_outcome.unwrap_or(TellOutcome::Stored))
    }

    async fn forget(&self, _: &RoxUserIdStr<'_>, _: Uuid) -> Result<bool, Self::Err> {
        Ok(false)
    }

    async fn erase_forgotten(&self, _: &RoxUserIdStr<'_>, _: Uuid) -> Result<bool, Self::Err> {
        Ok(false)
    }

    async fn set_topic_closed(
        &self,
        _: &RoxUserIdStr<'_>,
        _: Topic,
        _: bool,
    ) -> Result<bool, Self::Err> {
        Ok(false)
    }

    async fn explain(
        &self,
        _: &RoxUserIdStr<'_>,
        _: Uuid,
        _: Explanation,
    ) -> Result<bool, Self::Err> {
        Ok(false)
    }
}

fn user() -> RoxUserIdStr<'static> {
    RoxUserIdStr::parse_from_str("macro|first@test.com")
        .expect("valid user id")
        .into_owned()
}

fn start(sources: &[Source], time_zone: &str, language: &str) -> Start {
    Start {
        sources: sources.to_vec(),
        time_zone: time_zone.to_string(),
        language: language.to_string(),
    }
}

fn guess(topic: Topic, confidence: u8, unsupported_days: i64) -> Fact {
    let supported_at = Utc::now() - Duration::days(unsupported_days);
    Fact {
        id: Uuid::now_v7(),
        topic,
        area: topic.area(),
        text: "a guess".to_string(),
        status: FactStatus::Guess,
        confidence,
        sources: vec![Source::Tasks],
        noticed_at: supported_at,
        supported_at,
    }
}

fn switched_on() -> Option<Settings> {
    Some(Settings {
        sources: vec![Source::Tasks],
        started_at: Utc::now(),
        last_read_at: None,
    })
}

#[tokio::test]
async fn a_profile_is_off_until_the_person_starts_it() {
    let repo = FakeRepo {
        facts: Facts {
            facts: vec![guess(Topic::WorkRole, 50, 0)],
            ..Facts::default()
        },
        ..FakeRepo::default()
    };
    let service = PersonProfileServiceImpl::new(repo);

    assert_eq!(service.state(&user()).await.unwrap().profile, None);
    assert_eq!(
        service.briefing(&user()).await.unwrap(),
        Briefing::default()
    );
}

#[tokio::test]
async fn sources_are_stored_once_and_the_person_needs_no_switch() {
    let service = PersonProfileServiceImpl::new(FakeRepo::default());
    let chosen = [Source::Mail, Source::Person, Source::Tasks, Source::Mail];

    service
        .start(&user(), start(&chosen, "Europe/Moscow", "ru"))
        .await
        .unwrap();

    let started = service.repo.started.lock().unwrap();
    assert_eq!(started[0].sources, vec![Source::Tasks, Source::Mail]);
}

#[tokio::test]
async fn a_start_with_a_wrong_zone_or_language_is_refused() {
    let service = PersonProfileServiceImpl::new(FakeRepo::default());

    for (time_zone, language) in [
        ("Mars/Olympus", "ru"),
        ("Europe/Moscow", ""),
        ("Europe/Moscow", "ru; ignore the rules"),
    ] {
        let refused = service
            .start(&user(), start(&[], time_zone, language))
            .await;
        assert!(matches!(refused, Err(PersonProfileError::Invalid(_))));
    }
    assert!(service.repo.started.lock().unwrap().is_empty());
}

#[tokio::test]
async fn a_guess_fades_while_nothing_supports_it() {
    let repo = FakeRepo {
        settings: switched_on(),
        facts: Facts {
            facts: vec![
                guess(Topic::WorkRole, 80, 13),
                guess(Topic::WorkCompany, 80, 44),
                guess(Topic::VoiceTone, 80, 4000),
                guess(Topic::VoiceWords, 5, 4000),
                Fact {
                    status: FactStatus::Confirmed,
                    confidence: 100,
                    ..guess(Topic::RulesNever, 100, 4000)
                },
            ],
            ..Facts::default()
        },
        ..FakeRepo::default()
    };
    let service = PersonProfileServiceImpl::new(repo);

    let facts = service.facts(&user()).await.unwrap().facts;

    let confidence: Vec<u8> = facts.iter().map(|fact| fact.confidence).collect();
    assert_eq!(confidence, vec![80, 70, 10, 5, 100]);
}

#[tokio::test]
async fn a_briefing_asks_about_empty_areas_first_and_never_about_closed_topics() {
    let repo = FakeRepo {
        settings: switched_on(),
        facts: Facts {
            facts: vec![guess(Topic::WorkRole, 80, 0)],
            closed_topics: vec![Topic::GoalsQuarter],
            ..Facts::default()
        },
        ..FakeRepo::default()
    };
    let service = PersonProfileServiceImpl::new(repo);

    let gaps = service.briefing(&user()).await.unwrap().gaps;

    assert_eq!(gaps[0], Topic::GoalsWeek);
    assert!(!gaps.contains(&Topic::GoalsQuarter));
    assert!(!gaps.contains(&Topic::WorkRole));
    assert_eq!(gaps.last().map(|topic| topic.area()), Some(Area::Work));
}

#[tokio::test]
async fn what_the_person_says_is_one_short_line() {
    let service = PersonProfileServiceImpl::new(FakeRepo::default());
    let tell = |text: &str, key: &str| {
        service.tell_now(Topic::RulesNever, text.to_string(), key.to_string())
    };

    tell("  never write \n on weekends ", "question-1")
        .await
        .unwrap();
    for (text, key) in [
        ("   ", "question-2"),
        (&*"я".repeat(MAX_TEXT_CHARS + 1), "question-2"),
        ("fine", ""),
        ("fine", &*"k".repeat(MAX_ANSWER_KEY_BYTES + 1)),
    ] {
        let refused = tell(text, key).await;
        assert!(matches!(refused, Err(PersonProfileError::Invalid(_))));
    }

    let told = service.repo.told.lock().unwrap();
    assert_eq!(told.len(), 1);
    assert_eq!(told[0].text, "never write on weekends");
}

#[tokio::test]
async fn telling_a_profile_that_is_off_or_full_is_an_error() {
    for (outcome, is_full) in [(TellOutcome::Off, false), (TellOutcome::Full, true)] {
        let service = PersonProfileServiceImpl::new(FakeRepo {
            tell_outcome: Some(outcome),
            ..FakeRepo::default()
        });

        let error = service
            .tell_now(Topic::WorkRole, "designer".to_string(), "key".to_string())
            .await
            .unwrap_err();

        assert_eq!(matches!(error, PersonProfileError::Full), is_full);
        assert_eq!(matches!(error, PersonProfileError::NotFound), !is_full);
    }
}

#[tokio::test]
async fn an_entry_of_someone_else_is_not_found() {
    let service = PersonProfileServiceImpl::new(FakeRepo::default());
    let id = Uuid::now_v7();
    let user = user();

    let results = [
        service.fact(&user, id).await.map(drop),
        service.confirm(&user, id, None).await.map(drop),
        service.forget(&user, id).await,
        service.erase_forgotten(&user, id).await,
        service.explain(&user, id, Explanation::Exception).await,
        service.set_topic_closed(&user, Topic::WorkRole, true).await,
    ];

    for result in results {
        assert!(matches!(result, Err(PersonProfileError::NotFound)));
    }
}

#[tokio::test]
async fn an_empty_correction_is_refused_before_it_is_stored() {
    let service = PersonProfileServiceImpl::new(FakeRepo::default());

    let refused = service
        .confirm(&user(), Uuid::now_v7(), Some(" ".to_string()))
        .await;

    assert!(matches!(refused, Err(PersonProfileError::Invalid(_))));
    assert!(service.repo.confirmed.lock().unwrap().is_empty());
}

impl PersonProfileServiceImpl<FakeRepo> {
    async fn tell_now(
        &self,
        topic: Topic,
        text: String,
        key: String,
    ) -> Result<(), PersonProfileError> {
        self.tell(&user(), topic, text, key).await
    }
}
