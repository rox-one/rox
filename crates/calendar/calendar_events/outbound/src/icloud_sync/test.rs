use super::super::icloud_caldav::DiscoveredCalendar;
use super::*;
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
    let starts = Utc::now() - chrono::Duration::days(1);
    let ends = Utc::now() + chrono::Duration::days(7);
    let other = IndependentConnectionScope {
        actor: "macro|other@example.com".into(),
        ..scope.clone()
    };
    assert!(sync.list(&other).await.unwrap().is_empty());
    assert!(sync.set_selected(&other, id, true).await.is_err());
    assert!(sync.claim(&scope, id).await.is_err());
    sync.set_selected(&scope, id, true).await.unwrap();
    let stale = sync.claim(&scope, id).await.unwrap();
    assert!(sync.claim(&scope, id).await.is_err());
    sync.set_selected(&scope, id, false).await.unwrap();
    sync.set_selected(&scope, id, true).await.unwrap();
    let lease = sync.claim(&scope, id).await.unwrap();
    assert!(sync.commit(&stale, &[], starts, ends).await.is_err());
    let resource = CalendarResource {
        href: collection.resolve("/123/calendars/private/1.ics").unwrap(),
        etag: "\"v1\"".into(),
        ical: "BEGIN:VCALENDAR\nEND:VCALENDAR".into(),
    };
    sync.commit(&lease, &[resource], starts, ends)
        .await
        .unwrap();
    let coverage = sync.list(&scope).await.unwrap();
    assert_eq!(coverage[0].coverage_generation, Some(scope.generation));
    assert_eq!(coverage[0].coverage_start, Some(starts));
    assert_eq!(coverage[0].coverage_end, Some(ends));
    sqlx::query("UPDATE calendar_independent_collections SET next_due_at=now() WHERE id=$1")
        .bind(id)
        .execute(&db)
        .await
        .unwrap();
    let next = sync.claim(&scope, id).await.unwrap();
    sync.commit(&next, &[], starts, ends).await.unwrap();
    let count: i64 = sqlx::query_scalar(
        "SELECT count(*) FROM calendar_independent_resources WHERE collection_id=$1",
    )
    .bind(id)
    .fetch_one(&db)
    .await
    .unwrap();
    assert_eq!(count, 1);
    sqlx::query("UPDATE calendar_independent_collections SET next_due_at=now() WHERE id=$1")
        .bind(id)
        .execute(&db)
        .await
        .unwrap();
    let prior = sync.claim(&scope, id).await.unwrap();
    store.disconnect(&scope).await.unwrap();
    assert!(sync.commit(&prior, &[], starts, ends).await.is_err());
}
