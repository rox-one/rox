use rox_db_migrator::ROX_DB_MIGRATIONS;
use scheduled_action_core::initiative::InitiativeStore as _;
use scheduled_action_core::initiative::answers::{LookOutcome, LookReason};
use scheduled_action_core::initiative::settings::ProposalKind;
use sqlx::PgPool;

use super::super::test::{agents, noon, turn, user};
use super::*;
use crate::pg_bot_routines::test::insert_agent;
use crate::pg_scheduled_action_repo::test::{USER_A, USER_B};

fn proposal(title: &str, offer: Option<&str>) -> Proposal {
    Proposal {
        kind: ProposalKind::Brief,
        title: title.into(),
        text: "Bea asked.".into(),
        offer: offer.map(str::to_owned),
    }
}

fn posted(message: u128, text: &str) -> Posted {
    Posted {
        message_id: Uuid::from_u128(message),
        text: text.into(),
    }
}

/// A bot that brought two things at noon.
async fn with_two(pool: &PgPool) -> (PgInitiatives, BotId, Vec<BroughtProposal>) {
    let (bot, _) = agents(pool).await;
    let store = PgInitiatives::new(pool.clone());
    turn(&store, &user(USER_A), bot, true).await;
    let found = [proposal("The call", None), proposal("Bea", Some("Write."))];
    store
        .brought(bot, &posted(1, "Both"), &found, noon("2026-09-22"))
        .await
        .unwrap();
    let brought = store.recent(&user(USER_A), bot).await.unwrap().unwrap();
    (store, bot, brought)
}

async fn state(store: &PgInitiatives, id: Uuid) -> BroughtProposal {
    store.find(&user(USER_A), id).await.unwrap().unwrap().1
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn what_a_bot_brought_is_its_owners_only(pool: PgPool) {
    let (store, bot, brought) = with_two(&pool).await;
    let shown: Vec<_> = brought
        .iter()
        .map(|one| (one.title.as_str(), one.offer.as_deref(), one.state))
        .collect();
    let open = ProposalState::Open;
    assert_eq!(
        shown,
        [("The call", None, open), ("Bea", Some("Write."), open)]
    );
    let bots = store.enabled().await.unwrap();
    assert_eq!(bots[0].recent_proposals, ["Both"]);

    let stranger = user(USER_B);
    assert_eq!(store.recent(&stranger, bot).await.unwrap(), None);
    assert_eq!(store.find(&stranger, brought[0].id).await.unwrap(), None);
    let declined = KeptAnswer::Declined(DeclineScope::This);
    assert!(store.answer(brought[0].id, declined).await.unwrap());
    assert!(
        !store
            .forget_refusal(&stranger, brought[0].id)
            .await
            .unwrap()
    );
    assert_eq!(store.refused(bot).await.unwrap().len(), 1);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn one_is_answered_once_until_it_is_reopened(pool: PgPool) {
    let (store, bot, brought) = with_two(&pool).await;
    let id = brought[0].id;
    assert!(!store.answer(id, KeptAnswer::Reopened).await.unwrap());
    let similar = KeptAnswer::Declined(DeclineScope::Similar);
    assert!(store.answer(id, similar).await.unwrap());
    assert!(!store.answer(id, KeptAnswer::Accepted).await.unwrap());
    assert_eq!(
        state(&store, id).await.declined,
        Some(DeclineScope::Similar)
    );
    let refused = store.refused(bot).await.unwrap();
    assert_eq!(
        refused,
        [Refusal {
            id,
            kind: ProposalKind::Brief,
            title: "The call".into(),
            similar: true,
        }]
    );

    assert!(store.answer(id, KeptAnswer::Reopened).await.unwrap());
    assert!(store.refused(bot).await.unwrap().is_empty());
    assert_eq!(state(&store, id).await, brought[0]);

    // A kind is refused in the plan, not here.
    let kind = KeptAnswer::Declined(DeclineScope::Kind);
    assert!(store.answer(id, kind).await.unwrap());
    assert!(store.refused(bot).await.unwrap().is_empty());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn what_was_put_off_is_taken_by_one_and_again_when_posting_failed(pool: PgPool) {
    let (store, bot, brought) = with_two(&pool).await;
    let id = brought[1].id;
    let (due, retry) = (noon("2026-09-23"), noon("2026-09-24"));
    assert!(store.answer(id, KeptAnswer::Postponed(due)).await.unwrap());
    let early = store.take_due(bot, noon("2026-09-22"), retry).await;
    assert!(early.unwrap().is_empty());

    let taken = store.take_due(bot, due, retry).await.unwrap();
    assert_eq!(taken, [(id, proposal("Bea", Some("Write.")))]);
    let twice = store.take_due(bot, due, retry).await.unwrap();
    assert!(twice.is_empty());
    let retried = store.take_due(bot, retry, noon("2026-09-25")).await;
    assert_eq!(retried.unwrap().len(), 1);

    store.returned(&[id], &posted(2, "Again")).await.unwrap();
    let back = state(&store, id).await;
    assert_eq!(
        (back.state, back.postponed_until),
        (ProposalState::Open, None)
    );
    assert_eq!(back.message_id, Uuid::from_u128(2));
    assert_eq!(
        store.last_proposal(bot).await.unwrap().as_deref(),
        Some("Again")
    );
    let none = store.take_due(bot, noon("2026-10-01"), retry).await;
    assert!(none.unwrap().is_empty());

    assert_eq!(
        store.enabled().await.unwrap()[0].recent_proposals,
        ["Again", "Both"]
    );

    // Taken back while it was being posted: the new message shows it.
    assert!(store.answer(id, KeptAnswer::Postponed(due)).await.unwrap());
    store.take_due(bot, due, retry).await.unwrap();
    assert!(store.answer(id, KeptAnswer::Reopened).await.unwrap());
    store
        .returned(&[id], &posted(5, "Once more"))
        .await
        .unwrap();
    let back = state(&store, id).await;
    assert_eq!(back.state, ProposalState::Open);
    assert_eq!(back.message_id, Uuid::from_u128(5));

    // Answered while it was being posted.
    assert!(store.answer(id, KeptAnswer::Accepted).await.unwrap());
    store.returned(&[id], &posted(3, "Late")).await.unwrap();
    assert_eq!(state(&store, id).await.state, ProposalState::Accepted);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn old_looks_and_proposals_go_and_a_deleted_bot_leaves_nothing(pool: PgPool) {
    let (store, bot, brought) = with_two(&pool).await;
    let look = |at, note: Option<&str>| LookRecord {
        at,
        reason: LookReason::Events,
        outcome: LookOutcome::Silent,
        note: note.map(str::to_owned),
    };
    let first = look(noon("2026-09-22"), None);
    let second = look(noon("2026-10-20"), Some("All answered."));
    let third = look(noon("2026-10-30"), None);
    store.looked(bot, &first).await.unwrap();
    store.looked(bot, &second).await.unwrap();
    assert_eq!(store.looks(bot).await.unwrap(), [second.clone(), first]);
    store.looked(bot, &third).await.unwrap();
    assert_eq!(store.looks(bot).await.unwrap(), [third, second]);

    let id = brought[0].id;
    let this = KeptAnswer::Declined(DeclineScope::This);
    assert!(store.answer(id, this).await.unwrap());
    let winter = noon("2027-01-10");
    store
        .brought(bot, &posted(4, "New"), &[proposal("New", None)], winter)
        .await
        .unwrap();
    let recent = store.recent(&user(USER_A), bot).await.unwrap().unwrap();
    assert_eq!(recent.len(), 1);
    assert_eq!(store.refused(bot).await.unwrap().len(), 1, "it outlives it");

    store.delete_for_bot(bot).await.unwrap();
    let recent = store.recent(&user(USER_A), bot).await.unwrap().unwrap();
    assert!(recent.is_empty());
    assert!(store.refused(bot).await.unwrap().is_empty());
    assert!(store.looks(bot).await.unwrap().is_empty());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn the_pace_counts_all_of_an_owners_bots_and_who_answers(pool: PgPool) {
    let (store, bot, brought) = with_two(&pool).await;
    let owner = user(USER_A);
    let (today, tomorrow) = (noon("2026-09-22"), noon("2026-09-23"));
    let pace = async |day| store.pace(&owner, bot, day).await.unwrap();
    let counts = |today, unanswered| Pace { today, unanswered };
    assert_eq!(pace(today).await, counts(1, 1), "two in one message");
    assert_eq!(pace(tomorrow).await, counts(0, 1));

    let other = insert_agent(&pool, USER_A, "max", "in_memory").await;
    let one = [proposal("Cy", None)];
    store
        .brought(other, &posted(7, "Other"), &one, today)
        .await
        .unwrap();
    assert_eq!(pace(today).await, counts(2, 1));
    let stranger = store.pace(&user(USER_B), bot, today).await.unwrap();
    assert_eq!(stranger.today, 0);

    let declined = KeptAnswer::Declined(DeclineScope::This);
    assert!(store.answer(brought[1].id, declined).await.unwrap());
    assert_eq!(pace(today).await, counts(2, 0), "one button is an answer");
    store
        .brought(bot, &posted(8, "More"), &one, tomorrow)
        .await
        .unwrap();
    assert_eq!(pace(tomorrow).await, counts(1, 1));

    // So is a message of theirs after it, and the bot's own isn't.
    say(&pool, Uuid::from_u128(8), "bot", tomorrow).await;
    let later = tomorrow + chrono::Duration::minutes(5);
    say(&pool, Uuid::from_u128(9), "bot", later).await;
    assert_eq!(pace(tomorrow).await, counts(1, 1));
    say(&pool, Uuid::from_u128(10), USER_A, later).await;
    assert_eq!(pace(tomorrow).await, counts(1, 0));
}

/// `sender`'s message in the bot's chat.
async fn say(pool: &PgPool, id: Uuid, sender: &str, at: DateTime<Utc>) {
    sqlx::query!(
        "INSERT INTO comms_messages (
             id, sender_id, content, created_at, parent_entity_type, parent_entity_id
         ) VALUES ($1, $2, 'Hi', $3, 'document', 'chat')",
        id,
        sender,
        at,
    )
    .execute(pool)
    .await
    .unwrap();
}
