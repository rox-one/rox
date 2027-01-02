use std::sync::Mutex;

use super::*;
use crate::bot_limits::fakes::owner;

/// A living profile and what was asked for it, as one owner has them.
#[derive(Default)]
pub(in crate::initiative) struct Kept {
    pub(in crate::initiative) profile: Mutex<Understanding>,
    /// What the profile does with an answer, when it doesn't keep it.
    pub(in crate::initiative) refuses: Mutex<Option<Remembered>>,
    /// What the owner said, by topic.
    pub(in crate::initiative) said: Mutex<Vec<(String, String)>>,
    pub(in crate::initiative) closed: Mutex<Vec<String>>,
    pub(in crate::initiative) asked: Mutex<Vec<(DateTime<Utc>, AskedQuestion)>>,
}

pub(in crate::initiative) fn gap(topic: &str) -> Gap {
    Gap {
        topic: topic.into(),
        about: format!("what an answer on {topic} says"),
    }
}

pub(in crate::initiative) fn question(topic: &str) -> Question {
    Question {
        topic: topic.into(),
        text: "When do you plan your week?".into(),
        reason: "You moved Monday's planning twice.".into(),
        options: vec!["On Monday".into(), "On Friday".into()],
    }
}

impl Kept {
    /// A profile that lacks `topics`.
    pub(in crate::initiative) fn lacking(topics: &[&str]) -> Arc<Self> {
        Arc::new(Self {
            profile: Mutex::new(Understanding {
                facts: vec![KnownFact {
                    text: "You lead a team of four.".into(),
                    confirmed: true,
                }],
                gaps: topics.iter().map(|topic| gap(topic)).collect(),
            }),
            ..Self::default()
        })
    }

    pub(in crate::initiative) fn questions(self: &Arc<Self>) -> Questions {
        Questions::new(Arc::clone(self) as _, Arc::clone(self) as _)
    }

    /// Put a question on `topic` that was asked at `at` and is in `state`.
    pub(in crate::initiative) fn was_asked(
        &self,
        topic: &str,
        at: DateTime<Utc>,
        state: QuestionState,
    ) -> Uuid {
        let id = rox_uuid::generate_uuid_v7();
        let Question { text, options, .. } = question(topic);
        let asked = AskedQuestion {
            id,
            message_id: id,
            topic: topic.into(),
            text,
            options,
            state,
        };
        self.asked.lock().unwrap().push((at, asked));
        id
    }
}

#[async_trait::async_trait]
impl OwnerProfile for Kept {
    async fn understanding(&self, _: &RoxUserIdStr<'static>) -> Result<Understanding> {
        Ok(self.profile.lock().unwrap().clone())
    }

    async fn remember(
        &self,
        _: &RoxUserIdStr<'static>,
        topic: &str,
        said: String,
        _: Uuid,
    ) -> Result<Remembered> {
        if let Some(refused) = *self.refuses.lock().unwrap() {
            return Ok(refused);
        }
        self.said.lock().unwrap().push((topic.into(), said));
        Ok(Remembered::Kept)
    }

    async fn close_topic(&self, _: &RoxUserIdStr<'static>, topic: &str) -> Result<bool> {
        self.closed.lock().unwrap().push(topic.into());
        Ok(self.refuses.lock().unwrap().is_none())
    }
}

#[async_trait::async_trait]
impl QuestionStore for Kept {
    async fn asked(&self, _: &RoxUserIdStr<'static>, today: DateTime<Utc>) -> Result<Asked> {
        let all = self.asked.lock().unwrap();
        let since = |then| all.iter().filter(move |(at, _)| *at >= then);
        let week = week_start(today);
        Ok(Asked {
            topics: all.iter().map(|(_, one)| one.topic.clone()).collect(),
            today: since(today).count().try_into()?,
            this_week: since(week).count().try_into()?,
            waiting: since(week).any(|(_, one)| one.state == QuestionState::Open),
        })
    }

    async fn take(
        &self,
        owner: &RoxUserIdStr<'static>,
        _: BotId,
        new: &NewQuestion,
        today: DateTime<Utc>,
    ) -> Result<bool> {
        let asked = self.asked(owner, today).await?;
        if !asked.welcomes_another() || asked.topics.contains(&new.question.topic) {
            return Ok(false);
        }
        let one = AskedQuestion {
            id: new.id,
            message_id: new.message_id,
            topic: new.question.topic.clone(),
            text: new.question.text.clone(),
            options: new.question.options.clone(),
            state: QuestionState::Open,
        };
        self.asked.lock().unwrap().push((new.at, one));
        Ok(true)
    }

    async fn give_back(&self, question: Uuid) -> Result<()> {
        self.asked
            .lock()
            .unwrap()
            .retain(|(_, one)| one.id != question);
        Ok(())
    }

    async fn recent(
        &self,
        _: &RoxUserIdStr<'static>,
        _: BotId,
    ) -> Result<Option<Vec<AskedQuestion>>> {
        Ok(None)
    }

    async fn find(
        &self,
        _: &RoxUserIdStr<'static>,
        question: Uuid,
    ) -> Result<Option<AskedQuestion>> {
        let all = self.asked.lock().unwrap();
        let found = all.iter().find(|(_, one)| one.id == question);
        Ok(found.map(|(_, one)| one.clone()))
    }

    async fn settle(&self, question: Uuid, state: QuestionState) -> Result<bool> {
        for (_, one) in &mut *self.asked.lock().unwrap() {
            if one.id == question && one.state == QuestionState::Open {
                one.state = state;
                return Ok(true);
            }
        }
        Ok(false)
    }
}

fn midnight() -> DateTime<Utc> {
    "2026-09-22T04:00:00Z".parse().unwrap()
}

fn tell(text: &str) -> QuestionAnswer {
    QuestionAnswer::Tell { text: text.into() }
}

/// What comes of `answer` to `asked` from `requester`.
async fn answer(
    kept: &Arc<Kept>,
    requester: Requester,
    asked: Uuid,
    answer: QuestionAnswer,
) -> Result<AskedQuestion> {
    let questions = kept.questions();
    questions.answer(requester, &owner(), asked, answer).await
}

fn refusal(error: &anyhow::Error) -> Option<&InitiativeError> {
    error.downcast_ref()
}

/// The topics that may be asked about on the day that started at `today`.
async fn may_ask(kept: &Arc<Kept>, today: DateTime<Utc>) -> Vec<String> {
    let known = kept.questions().understanding(&owner(), today).await;
    let known = known.unwrap();
    assert_eq!(known.facts.len(), 1, "facts are told whatever the limits");
    known.gaps.into_iter().map(|gap| gap.topic).collect()
}

#[tokio::test]
async fn one_question_a_day_three_in_seven_days_and_a_topic_once() {
    let kept = Kept::lacking(&["rhythm", "goals", "tools", "people"]);
    let days = Duration::days;
    let today = midnight();
    assert_eq!(may_ask(&kept, today).await.len(), 4);

    kept.was_asked("rhythm", today - days(5), QuestionState::Answered);
    assert_eq!(may_ask(&kept, today).await, ["goals", "tools", "people"]);
    kept.was_asked("goals", today - days(1), QuestionState::Closed);
    assert_eq!(may_ask(&kept, today).await, ["tools", "people"]);
    kept.was_asked("tools", today, QuestionState::Answered);
    assert!(may_ask(&kept, today).await.is_empty(), "one today");
    assert!(may_ask(&kept, today + days(1)).await.is_empty(), "three");
    assert_eq!(may_ask(&kept, today + days(2)).await, ["people"]);
}

#[tokio::test]
async fn nothing_is_asked_while_a_question_of_this_week_waits() {
    let kept = Kept::lacking(&["rhythm", "goals"]);
    let asked_at = midnight();
    kept.was_asked("rhythm", asked_at, QuestionState::Open);
    for day in 0..7 {
        let today = asked_at + Duration::days(day);
        assert!(may_ask(&kept, today).await.is_empty(), "{day}");
    }
    assert_eq!(
        may_ask(&kept, asked_at + Duration::days(7)).await,
        ["goals"]
    );
}

#[tokio::test]
async fn an_answer_goes_to_the_profile_with_its_question() {
    let kept = Kept::lacking(&[]);
    let asked = kept.was_asked("rhythm", midnight(), QuestionState::Open);
    let answer = |text: &str| answer(&kept, Requester::Person, asked, tell(text));

    let error = answer(" \n\0 ").await.unwrap_err();
    assert_eq!(refusal(&error), Some(&InitiativeError::UnfitAnswer));
    let error = answer(&"я".repeat(LONGEST_ANSWER + 1)).await.unwrap_err();
    assert_eq!(refusal(&error), Some(&InitiativeError::UnfitAnswer));
    assert!(kept.said.lock().unwrap().is_empty());

    let answered = answer("On\nFriday").await.unwrap();
    assert_eq!(answered.state, QuestionState::Answered);
    let said = "When do you plan your week? On Friday".to_owned();
    assert_eq!(*kept.said.lock().unwrap(), [("rhythm".to_owned(), said)]);

    let error = answer("On Monday").await.unwrap_err();
    assert_eq!(refusal(&error), Some(&InitiativeError::AnsweredAlready));
    assert_eq!(kept.said.lock().unwrap().len(), 1);
}

#[test]
fn a_long_answer_is_kept_without_its_question() {
    let long = "я".repeat(LONGEST_ANSWER);
    assert_eq!(said("When?", &long), Some(long));
}

#[tokio::test]
async fn a_topic_its_owner_closes_is_not_learned_about() {
    let kept = Kept::lacking(&[]);
    let asked = kept.was_asked("rhythm", midnight(), QuestionState::Open);
    let close = QuestionAnswer::Close {};
    let closed = answer(&kept, Requester::Person, asked, close);
    assert_eq!(closed.await.unwrap().state, QuestionState::Closed);
    assert_eq!(*kept.closed.lock().unwrap(), ["rhythm"]);
    assert!(kept.said.lock().unwrap().is_empty());
}

#[tokio::test]
async fn what_the_profile_did_not_keep_stays_open() {
    let kept = Kept::lacking(&[]);
    let asked = kept.was_asked("rhythm", midnight(), QuestionState::Open);
    for (refused, error) in [
        (Remembered::Off, InitiativeError::UnknownQuestion),
        (Remembered::Full, InitiativeError::ProfileFull),
    ] {
        *kept.refuses.lock().unwrap() = Some(refused);
        let answered = answer(&kept, Requester::Person, asked, tell("On Friday"));
        assert_eq!(refusal(&answered.await.unwrap_err()), Some(&error));
    }
    let asked = kept.asked.lock().unwrap();
    assert_eq!(asked[0].1.state, QuestionState::Open);
}

#[tokio::test]
async fn a_program_tells_the_profile_nothing() {
    let kept = Kept::lacking(&[]);
    let asked = kept.was_asked("rhythm", midnight(), QuestionState::Open);
    for said in [tell("On Friday"), QuestionAnswer::Close {}] {
        let answered = answer(&kept, Requester::Program, asked, said);
        let error = answered.await.unwrap_err();
        assert_eq!(refusal(&error), Some(&InitiativeError::OnlyOwner));
    }
    assert!(kept.said.lock().unwrap().is_empty());
    assert!(kept.closed.lock().unwrap().is_empty());
}

#[test]
fn only_a_short_question_on_an_open_topic_with_answers_is_asked() {
    let gaps = [gap("rhythm")];
    let good = question("rhythm");
    assert_eq!(good.clone().tidied(&gaps), Some(good.clone()));

    let twice = Question {
        text: " When do\nyou plan? ".into(),
        options: ["Monday", "Monday ", "Friday"].map(Into::into).into(),
        ..good.clone()
    };
    let tidied = twice.tidied(&gaps).unwrap();
    assert_eq!(tidied.text, "When do you plan?");
    assert_eq!(tidied.options, ["Monday", "Friday"]);

    let options = |options: &[&str]| Question {
        options: options.iter().map(|one| (*one).to_owned()).collect(),
        ..good.clone()
    };
    for (why, bad) in [
        ("another topic", question("health")),
        ("one answer", options(&["Yes", "Yes"])),
        ("five answers", options(&["1", "2", "3", "4", "5"])),
        ("an empty answer", options(&["Yes", "No", " "])),
        ("a long answer", options(&["Yes", &"n".repeat(61)])),
        (
            "a long question",
            Question {
                text: "w".repeat(141),
                ..good.clone()
            },
        ),
        (
            "no reason",
            Question {
                reason: String::new(),
                ..good.clone()
            },
        ),
    ] {
        assert_eq!(bad.tidied(&gaps), None, "{why}");
    }
}

#[test]
fn nothing_in_a_question_loads_by_itself() {
    let question = Question {
        text: "Is ![x](https://x.test/a.png) yours?".into(),
        ..question("rhythm")
    };
    let [text, _] = question.shown();
    assert!(!text.contains("![x]("), "{text}");
}
