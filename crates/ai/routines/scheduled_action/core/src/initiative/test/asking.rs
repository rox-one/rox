//! Questions a bot asks its owner after a look.

use super::super::questions::QuestionState;
use super::super::questions::test::question;
use super::*;

const ASKED: &str = "asks: When do you plan your week?";

/// Bots whose writer asks about the owner's rhythm.
fn curious() -> Arc<Bots> {
    let bots = bots();
    *bots.asks.lock().unwrap() = Some(question("rhythm"));
    bots
}

fn outcome(bots: &Bots) -> LookOutcome {
    bots.log.lock().unwrap().last().unwrap().outcome
}

#[tokio::test]
async fn it_knows_its_owner_and_asks_after_what_it_proposes() {
    let bots = curious();
    bots.look(morning()).await;
    assert_eq!(bots.posted(), ["Answer Ada", ASKED]);
    let understood = bots.understood.lock().unwrap().clone();
    assert_eq!(understood, *bots.kept.profile.lock().unwrap());
}

#[tokio::test]
async fn a_question_alone_needs_no_room_for_proposals() {
    let bots = curious();
    bots.proposes.lock().unwrap().clear();
    *bots.between.lock().unwrap() = Some(Box::new(|bots| {
        *bots.pace.lock().unwrap() = Pace {
            today: 2,
            unanswered: 0,
        };
    }));
    bots.look(morning()).await;
    assert_eq!(bots.posted(), [ASKED]);
    assert_eq!(outcome(&bots), LookOutcome::Wrote);
}

#[tokio::test]
async fn without_a_gap_or_a_profile_nothing_is_asked() {
    for change in [
        |known: &mut Understanding| known.gaps.retain(|gap| gap.topic != "rhythm"),
        |known: &mut Understanding| *known = Understanding::default(),
    ] {
        let bots = curious();
        bots.proposes.lock().unwrap().clear();
        change(&mut bots.kept.profile.lock().unwrap());
        bots.look(morning()).await;
        assert!(bots.posted().is_empty());
        assert_eq!(outcome(&bots), LookOutcome::Silent);
    }
}

#[tokio::test]
async fn another_bots_question_meanwhile_keeps_this_one_back() {
    let bots = curious();
    *bots.between.lock().unwrap() = Some(Box::new(|bots| {
        bots.kept.was_asked("goals", morning(), QuestionState::Open);
    }));
    bots.look(morning()).await;
    assert_eq!(bots.posted(), ["Answer Ada"]);
    assert_eq!(bots.kept.asked.lock().unwrap().len(), 1);
}

#[tokio::test]
async fn a_question_that_could_not_be_posted_is_not_counted() {
    let bots = curious();
    bots.chat_works.store(false, Ordering::SeqCst);
    bots.look(morning()).await;
    assert_eq!(bots.posted(), ["Answer Ada"]);
    assert_eq!(outcome(&bots), LookOutcome::Wrote, "its owner has those");
    assert!(bots.kept.asked.lock().unwrap().is_empty());
}

#[tokio::test]
async fn a_bot_turned_off_meanwhile_asks_nothing() {
    let bots = curious();
    bots.proposes.lock().unwrap().clear();
    *bots.between.lock().unwrap() = Some(Box::new(|bots| {
        bots.enabled.store(false, Ordering::SeqCst);
    }));
    bots.look(morning()).await;
    assert!(bots.posted().is_empty());
    assert!(bots.kept.asked.lock().unwrap().is_empty());
}
