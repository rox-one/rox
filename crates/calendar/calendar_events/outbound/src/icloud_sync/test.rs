use super::super::icloud_caldav::DiscoveredCalendar;
use super::*;
use chrono::SubsecRound;
use rox_db_migrator::ROX_DB_MIGRATIONS;
use rox_kms::{FakeKms, SecretString};
#[sqlx::test(migrator = "ROX_DB_MIGRATIONS")]
async fn private_selection_fences_stale_lease_and_non_destructive_snapshots(db: PgPool) {
    let owner = Uuid::now_v7();
    let scope = IndependentConnectionScope {
        owner,
        actor: "macro|owner@example.com".into(),
        connection: Uuid::now_v7(),
        generation: 1,
    };
    sqlx::query("INSERT INTO rox_user(id,username,email,stripe_customer_id) VALUES($1,$2,'owner@example.com',$3)")
 .bind(owner).bind(&scope.actor).bind(owner.to_string()).execute(&db).await.unwrap();
    sqlx::query(r#"INSERT INTO "User"(id,email,rox_user_id) VALUES($1,'owner@example.com',$2)"#)
        .bind(&scope.actor)
        .bind(owner)
        .execute(&db)
        .await
        .unwrap();
    let base = ICloudEndpoint::discovery();
    let home = base.resolve("/123/calendars/").unwrap();
    let collection = home.resolve("/123/calendars/private/").unwrap();
    let account = DiscoveredAccount {
        principal: base.resolve("/123/principal/").unwrap(),
        home,
        calendars: vec![DiscoveredCalendar {
            collection: collection.clone(),
            display_name: "Private".into(),
            privileges: super::super::icloud_caldav::CalendarPrivileges::default(),
        }],
    };
    let store = PgICloudConnections::new(
        db.clone(),
        FakeKms::new(),
        "alias/test-icloud-calendar".parse().unwrap(),
    );
    store
        .create_verified(
            &scope,
            "alice@example.com",
            &SecretString::new("synthetic-app-password".into()),
            &account,
        )
        .await
        .unwrap();
    let sync = PgICloudSync(db.clone());
    sync.record_discovery(&scope, &account).await.unwrap();
    let rows = sync.list(&scope).await.unwrap();
    assert_eq!(rows.len(), 1);
    assert!(!rows[0].selected);
    let id = rows[0].id;
    let starts = Utc::now().trunc_subsecs(6) - chrono::Duration::days(1);
    let ends = Utc::now().trunc_subsecs(6) + chrono::Duration::days(7);
    let other = IndependentConnectionScope {
        actor: "macro|other@example.com".into(),
        ..scope.clone()
    };
    assert!(sync.list(&other).await.unwrap().is_empty());
    assert!(sync.set_selected(&other, id, true).await.is_err());
    assert!(sync.claim(&scope, id, ICloudReadReason::Due).await.is_err());
    sync.set_selected(&scope, id, true).await.unwrap();
    let stale = sync.claim(&scope, id, ICloudReadReason::Due).await.unwrap();
    assert!(sync.claim(&scope, id, ICloudReadReason::Due).await.is_err());
    sync.set_selected(&scope, id, false).await.unwrap();
    sync.set_selected(&scope, id, true).await.unwrap();
    let lease = sync.claim(&scope, id, ICloudReadReason::Due).await.unwrap();
    assert!(sync.commit(&stale, &[], starts, ends).await.is_err());
    let event = || CalendarResource {
        href: collection.resolve("/123/calendars/private/1.ics").unwrap(),
        etag: "\"v1\"".into(),
        ical: "BEGIN:VCALENDAR\nEND:VCALENDAR".into(),
    };
    sync.commit(&lease, &[event()], starts, ends).await.unwrap();
    let coverage = sync.list(&scope).await.unwrap();
    assert_eq!(coverage[0].coverage_generation, Some(scope.generation));
    assert_eq!(coverage[0].coverage_start, Some(starts));
    assert_eq!(coverage[0].coverage_end, Some(ends));
    // The next scheduled read is minutes away. Its owner needn't wait for it,
    // but can't repeat reads one after another either.
    assert!(
        sync.claim(&scope, id, ICloudReadReason::Owner)
            .await
            .is_err()
    );
    sqlx::query("UPDATE calendar_independent_collections SET last_synced_at=now()-interval '1 minute' WHERE id=$1")
        .bind(id)
        .execute(&db)
        .await
        .unwrap();
    assert!(sync.claim(&scope, id, ICloudReadReason::Due).await.is_err());
    let next = sync
        .claim(&scope, id, ICloudReadReason::Owner)
        .await
        .unwrap();
    sync.commit(&next, &[], starts, ends).await.unwrap();
    let copies = || async {
        sqlx::query_scalar::<_, i64>(
            "SELECT count(*) FROM calendar_independent_resources WHERE collection_id=$1",
        )
        .bind(id)
        .fetch_one(&db)
        .await
        .unwrap()
    };
    assert_eq!(copies().await, 1);
    sqlx::query("UPDATE calendar_independent_collections SET next_due_at=now() WHERE id=$1")
        .bind(id)
        .execute(&db)
        .await
        .unwrap();
    let prior = sync.claim(&scope, id, ICloudReadReason::Due).await.unwrap();
    sync.commit(&prior, &[event()], starts, ends).await.unwrap();

    sync.set_selected(&scope, id, false).await.unwrap();
    assert_eq!(copies().await, 0);
    sync.set_selected(&scope, id, true).await.unwrap();
    let again = sync.claim(&scope, id, ICloudReadReason::Due).await.unwrap();
    sync.commit(&again, &[event()], starts, ends).await.unwrap();

    // A closed account's calendar isn't read, on schedule or on request, and a
    // restored one is read again.
    sqlx::query("UPDATE calendar_independent_collections SET next_due_at=now() WHERE id=$1")
        .bind(id)
        .execute(&db)
        .await
        .unwrap();
    let owner_account = Uuid::now_v7();
    sqlx::query("INSERT INTO accounts(id,status) VALUES($1,'active')")
        .bind(owner_account)
        .execute(&db)
        .await
        .unwrap();
    sqlx::query(
        "INSERT INTO account_user_links(account_id,user_profile_id,rox_user_id) VALUES($1,$2,$3)",
    )
    .bind(owner_account)
    .bind(&scope.actor)
    .bind(owner)
    .execute(&db)
    .await
    .unwrap();
    for status in ["closed", "suspended"] {
        let in_flight = sync.claim(&scope, id, ICloudReadReason::Due).await.unwrap();
        for (now, open) in [(status, false), ("active", true)] {
            sqlx::query("UPDATE accounts SET status=$2 WHERE id=$1")
                .bind(owner_account)
                .bind(now)
                .execute(&db)
                .await
                .unwrap();
            assert_eq!(store.credentials(&scope).await.is_ok(), open);
            assert_eq!(
                sync.commit(&in_flight, &[event()], starts, ends)
                    .await
                    .is_ok(),
                open
            );
            sqlx::query("UPDATE calendar_independent_collections SET next_due_at=now(),lease_until=lease_until-interval '1 hour' WHERE id=$1")
                .bind(id)
                .execute(&db)
                .await
                .unwrap();
            assert_eq!(
                sync.due(&[owner], 12).await.unwrap().len(),
                usize::from(open)
            );
            if !open {
                assert!(
                    sync.claim(&scope, id, ICloudReadReason::Owner)
                        .await
                        .is_err()
                );
                sqlx::query("UPDATE calendar_independent_collections SET lease_until=lease_until+interval '1 hour' WHERE id=$1")
                    .bind(id)
                    .execute(&db)
                    .await
                    .unwrap();
            }
        }
    }

    // A failed read waits its turn, whoever asks.
    let failed = sync.claim(&scope, id, ICloudReadReason::Due).await.unwrap();
    sync.defer(&failed).await.unwrap();
    sqlx::query("UPDATE calendar_independent_collections SET last_synced_at=now()-interval '1 minute' WHERE id=$1")
        .bind(id)
        .execute(&db)
        .await
        .unwrap();
    assert!(
        sync.claim(&scope, id, ICloudReadReason::Owner)
            .await
            .is_err()
    );

    // The text of an unfinished write goes with the events.
    sqlx::query(
        r#"INSERT INTO calendar_independent_write_intents(id,connection_id,collection_id,owner_uuid,owner_user_id,connection_generation,selection_generation,privilege_generation,action,href,payload,request,status)
           VALUES($1,$2,$3,$4,$5,1,1,1,'create','/x.ics','BEGIN:VCALENDAR',to_jsonb(repeat('0',64)),'uncertain')"#,
    )
    .bind(Uuid::now_v7())
    .bind(scope.connection)
    .bind(id)
    .bind(owner)
    .bind(&scope.actor)
    .execute(&db)
    .await
    .unwrap();
    assert_eq!(copies().await, 1);
    let reconnected = store
        .reconnect_verified(
            &scope,
            "alice@example.com",
            &SecretString::new("synthetic-new-password".into()),
            &account,
        )
        .await
        .unwrap();
    assert_eq!(copies().await, 0);
    let (status, payload): (String, Option<String>) = sqlx::query_as(
        "SELECT status,payload FROM calendar_independent_write_intents WHERE collection_id=$1",
    )
    .bind(id)
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!((status.as_str(), payload), ("expired", None));

    let read = sync
        .claim(&reconnected, id, ICloudReadReason::Due)
        .await
        .unwrap();
    sync.commit(&read, &[event()], starts, ends).await.unwrap();
    sqlx::query("UPDATE calendar_independent_collections SET next_due_at=now() WHERE id=$1")
        .bind(id)
        .execute(&db)
        .await
        .unwrap();
    let live = sync
        .claim(&reconnected, id, ICloudReadReason::Due)
        .await
        .unwrap();
    assert_eq!(copies().await, 1);
    store.disconnect(&reconnected).await.unwrap();
    assert_eq!(copies().await, 0);
    assert!(sync.commit(&live, &[event()], starts, ends).await.is_err());
}
