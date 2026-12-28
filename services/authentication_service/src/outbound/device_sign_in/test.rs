use super::*;
use rox_db_migrator::ROX_DB_MIGRATIONS;

const PROFILE: &str = "macro|owner@example.com";
const CODE: SecretHash = [1; 32];
const SECRET: SecretHash = [2; 32];
const LIFETIME: Duration = Duration::minutes(5);

async fn owner(db: &PgPool, profile: &str) -> Owner {
    let account_id = Uuid::now_v7();
    sqlx::query!(
        "INSERT INTO accounts (id, status) VALUES ($1, 'active')",
        account_id
    )
    .execute(db)
    .await
    .unwrap();
    sqlx::query!(
        "INSERT INTO account_user_links (account_id, user_profile_id, is_primary)
         VALUES ($1, $2, TRUE)",
        account_id,
        profile,
    )
    .execute(db)
    .await
    .unwrap();
    Owner {
        account_id,
        user_id: profile.to_owned(),
    }
}

fn device(secret_hash: SecretHash) -> NewDevice {
    NewDevice {
        secret_hash,
        match_code: "4821".into(),
        user_agent: Some("Phone".into()),
        expires_at: Utc::now() + LIFETIME,
    }
}

async fn expire(db: &PgPool) {
    sqlx::query!("UPDATE device_sign_in_requests SET expires_at = now() - interval '1 second'")
        .execute(db)
        .await
        .unwrap();
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_scanned_code_signs_in_once_and_only_after_the_approval(db: PgPool) {
    let requests = DeviceSignInRequests::new(db.clone());
    let owner = owner(&db, PROFILE).await;
    let (id, _) = requests.offer_link(&owner, &CODE, LIFETIME).await.unwrap();
    assert_eq!(
        requests.link_owner(&CODE).await.unwrap(),
        Some(owner.clone())
    );
    assert!(requests.waiting(owner.account_id).await.unwrap().is_empty());

    let claimed = requests.claim_link(&CODE, &device(SECRET)).await.unwrap();
    assert_eq!(claimed, Some(owner.clone()));
    // The code is spent: a second device that saw it gets nothing.
    assert_eq!(requests.link_owner(&CODE).await.unwrap(), None);
    let second = requests.claim_link(&CODE, &device([3; 32])).await.unwrap();
    assert_eq!(second, None);
    assert_eq!(requests.take(&[3; 32]).await.unwrap(), Taken::Gone);

    let waiting = requests.waiting(owner.account_id).await.unwrap();
    assert_eq!(waiting.len(), 1);
    assert_eq!(
        (waiting[0].id, waiting[0].match_code.as_str()),
        (id, "4821")
    );
    assert_eq!(requests.take(&SECRET).await.unwrap(), Taken::Waiting);

    let approved = requests.decide(owner.account_id, id, Decision::Approve);
    assert!(approved.await.unwrap());
    let kind = RequestKind::Link;
    let expected = Taken::Approved { kind, owner };
    assert_eq!(requests.take(&SECRET).await.unwrap(), expected);
    assert_eq!(requests.take(&SECRET).await.unwrap(), Taken::Gone);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn only_the_account_itself_answers_a_request(db: PgPool) {
    let requests = DeviceSignInRequests::new(db.clone());
    let owner_of_request = owner(&db, PROFILE).await;
    let stranger = owner(&db, "macro|stranger@example.com").await;
    let device = device(SECRET);
    let asked = requests.ask_by_email_code(&owner_of_request, &device);
    assert_eq!(asked.await.unwrap(), ("4821".to_owned(), true));
    let id = requests.waiting(owner_of_request.account_id).await.unwrap()[0].id;

    assert!(
        requests
            .waiting(stranger.account_id)
            .await
            .unwrap()
            .is_empty()
    );
    let foreign = requests.decide(stranger.account_id, id, Decision::Approve);
    assert!(!foreign.await.unwrap());
    assert_eq!(requests.take(&SECRET).await.unwrap(), Taken::Waiting);

    let declined = requests.decide(owner_of_request.account_id, id, Decision::Decline);
    assert!(declined.await.unwrap());
    assert_eq!(requests.take(&SECRET).await.unwrap(), Taken::Declined);
    // A declined device can't be let in later.
    let late = requests.decide(owner_of_request.account_id, id, Decision::Approve);
    assert!(!late.await.unwrap());
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn asking_again_keeps_the_request_and_its_number(db: PgPool) {
    let requests = DeviceSignInRequests::new(db.clone());
    let owner = owner(&db, PROFILE).await;
    let asking = device(SECRET);
    let first = requests.ask_by_email_code(&owner, &asking);
    assert_eq!(first.await.unwrap(), ("4821".to_owned(), true));
    let again = NewDevice {
        match_code: "9999".into(),
        ..device(SECRET)
    };
    let second = requests.ask_by_email_code(&owner, &again);
    assert_eq!(second.await.unwrap(), ("4821".to_owned(), false));
    assert_eq!(requests.waiting(owner.account_id).await.unwrap().len(), 1);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn nothing_works_after_it_expires(db: PgPool) {
    let requests = DeviceSignInRequests::new(db.clone());
    let owner = owner(&db, PROFILE).await;
    requests.offer_link(&owner, &CODE, LIFETIME).await.unwrap();
    expire(&db).await;
    assert_eq!(requests.link_owner(&CODE).await.unwrap(), None);
    let claimed = requests.claim_link(&CODE, &device(SECRET)).await.unwrap();
    assert_eq!(claimed, None);

    let asking = device(SECRET);
    let asked = requests.ask_by_email_code(&owner, &asking);
    asked.await.unwrap();
    let id = requests.waiting(owner.account_id).await.unwrap()[0].id;
    assert!(
        requests
            .decide(owner.account_id, id, Decision::Approve)
            .await
            .unwrap()
    );
    expire(&db).await;
    assert_eq!(requests.take(&SECRET).await.unwrap(), Taken::Gone);

    // The next request sweeps the expired ones.
    requests.offer_link(&owner, &CODE, LIFETIME).await.unwrap();
    let rows = sqlx::query_scalar!(r#"SELECT count(*) AS "n!" FROM device_sign_in_requests"#)
        .fetch_one(&db)
        .await
        .unwrap();
    assert_eq!(rows, 1);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn concurrent_polls_get_one_session(db: PgPool) {
    let requests = DeviceSignInRequests::new(db.clone());
    let owner = owner(&db, PROFILE).await;
    let asking = device(SECRET);
    let asked = requests.ask_by_email_code(&owner, &asking);
    asked.await.unwrap();
    let id = requests.waiting(owner.account_id).await.unwrap()[0].id;
    let approved = requests.decide(owner.account_id, id, Decision::Approve);
    assert!(approved.await.unwrap());

    let polls = (0..8).map(|_| {
        let requests = requests.clone();
        tokio::spawn(async move { requests.take(&SECRET).await.unwrap() })
    });
    let mut sessions = 0;
    for poll in polls.collect::<Vec<_>>() {
        if matches!(poll.await.unwrap(), Taken::Approved { .. }) {
            sessions += 1;
        }
    }
    assert_eq!(sessions, 1);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_username_names_its_active_account_only(db: PgPool) {
    let owner = owner(&db, PROFILE).await;
    sqlx::query!(
        "INSERT INTO handles (normalized, owner_kind, account_id, state)
         VALUES ('alice', 'account', $1, 'active'), ('old', 'account', $1, 'retired')",
        owner.account_id,
    )
    .execute(&db)
    .await
    .unwrap();
    let handle = |name| rox_user_id::handle::MailboxHandle::parse(name).unwrap();
    let found = profile_of_handle(&db, &handle("alice")).await.unwrap();
    assert_eq!(found.as_deref(), Some(PROFILE));
    assert_eq!(profile_of_handle(&db, &handle("old")).await.unwrap(), None);
    assert_eq!(
        profile_of_handle(&db, &handle("somebody-else"))
            .await
            .unwrap(),
        None
    );
}

/// A request made with an emailed code, and its id.
async fn asked(requests: &DeviceSignInRequests, owner: &Owner) -> Uuid {
    let asking = device(SECRET);
    requests.ask_by_email_code(owner, &asking).await.unwrap();
    requests.waiting(owner.account_id).await.unwrap()[0].id
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn an_approval_outlives_a_session_that_could_not_be_made(db: PgPool) {
    let requests = DeviceSignInRequests::new(db.clone());
    let owner = owner(&db, PROFILE).await;
    let id = asked(&requests, &owner).await;
    // Nothing to give back before the person said yes.
    requests.give_back(&SECRET).await.unwrap();
    assert_eq!(requests.take(&SECRET).await.unwrap(), Taken::Waiting);

    let approved = requests.decide(owner.account_id, id, Decision::Approve);
    assert!(approved.await.unwrap());
    for _ in 0..2 {
        let taken = requests.take(&SECRET).await.unwrap();
        assert!(matches!(taken, Taken::Approved { .. }));
        requests.give_back(&SECRET).await.unwrap();
    }
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn a_withdrawn_request_leaves_the_signed_in_devices(db: PgPool) {
    let requests = DeviceSignInRequests::new(db.clone());
    let owner = owner(&db, PROFILE).await;
    let id = asked(&requests, &owner).await;
    let withdrawn = requests.withdraw(&SECRET).await.unwrap();
    assert_eq!(withdrawn.as_ref(), Some(&owner));
    assert!(requests.waiting(owner.account_id).await.unwrap().is_empty());
    let late = requests.decide(owner.account_id, id, Decision::Approve);
    assert!(!late.await.unwrap());
    assert_eq!(requests.withdraw(&SECRET).await.unwrap(), None);
}

#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn signing_other_devices_out_ends_an_approved_request(db: PgPool) {
    let requests = DeviceSignInRequests::new(db.clone());
    let owner = owner(&db, PROFILE).await;
    let id = asked(&requests, &owner).await;
    let approved = requests.decide(owner.account_id, id, Decision::Approve);
    assert!(approved.await.unwrap());
    let mut connection = db.acquire().await.unwrap();
    end_all_requests(&mut connection, owner.account_id)
        .await
        .unwrap();
    assert_eq!(requests.take(&SECRET).await.unwrap(), Taken::Gone);
}
