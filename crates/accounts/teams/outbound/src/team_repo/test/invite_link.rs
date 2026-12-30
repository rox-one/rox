use uuid::Uuid;

use super::*;
use teams_core::model::{TeamInviteLinkTeam, TeamInviteLinkToken};

const TEAM_1: Uuid = Uuid::from_u128(0x11111111_1111_1111_1111_111111111111);
const TEAM_2: Uuid = Uuid::from_u128(0x22222222_2222_2222_2222_222222222222);

fn creator() -> RoxUserIdStr<'static> {
    RoxUserIdStr::parse_from_str("macro|user@user.com").unwrap()
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../../../fixtures", scripts("teams"))
)]
async fn invite_links_are_set_reset_and_turned_off_per_team(
    pool: Pool<Postgres>,
) -> anyhow::Result<()> {
    let team_repo = TeamRepositoryImpl::new(pool);

    assert_eq!(team_repo.get_team_invite_link(&TEAM_1).await?, None);

    let first = TeamInviteLinkToken::generate();
    team_repo
        .set_team_invite_link(&TEAM_1, &first, &creator())
        .await?;
    assert_eq!(team_repo.get_team_invite_link(&TEAM_1).await?, Some(first));
    assert_eq!(
        team_repo.get_team_invite_link_creator(&first).await?,
        Some(creator())
    );
    assert_eq!(
        team_repo.get_team_by_invite_link(&first).await?,
        Some(TeamInviteLinkTeam {
            team_id: TEAM_1,
            team_name: "team1".to_string(),
        })
    );

    // Resetting replaces the token, so the old link stops resolving.
    let reset = TeamInviteLinkToken::generate();
    team_repo
        .set_team_invite_link(&TEAM_1, &reset, &creator())
        .await?;
    assert_eq!(team_repo.get_team_invite_link(&TEAM_1).await?, Some(reset));
    assert_eq!(team_repo.get_team_by_invite_link(&first).await?, None);

    // Another team's link is independent.
    let other = TeamInviteLinkToken::generate();
    team_repo
        .set_team_invite_link(&TEAM_2, &other, &creator())
        .await?;

    team_repo.delete_team_invite_link(&TEAM_1).await?;
    assert_eq!(team_repo.get_team_invite_link(&TEAM_1).await?, None);
    assert_eq!(team_repo.get_team_by_invite_link(&reset).await?, None);
    assert_eq!(team_repo.get_team_invite_link(&TEAM_2).await?, Some(other));

    // Turning off a team with no link is a no-op.
    team_repo.delete_team_invite_link(&TEAM_1).await?;

    Ok(())
}

#[sqlx::test(
    migrator = "ROX_DB_MIGRATIONS",
    fixtures(path = "../../../fixtures", scripts("teams"))
)]
async fn a_first_app_link_keeps_the_public_address_and_a_reset_replaces_it(
    pool: Pool<Postgres>,
) -> anyhow::Result<()> {
    let team_repo = TeamRepositoryImpl::new(pool.clone());
    let set_link = async || {
        let token = TeamInviteLinkToken::generate();
        team_repo
            .set_team_invite_link(&TEAM_1, &token, &creator())
            .await?;
        sqlx::query_scalar::<_, i32>(
            "SELECT generation FROM team_invite_links_v2 WHERE team_id = $1 AND revoked_at IS NULL",
        )
        .bind(TEAM_1)
        .fetch_all(&pool)
        .await
        .map_err(anyhow::Error::from)
    };
    assert_eq!(set_link().await?, [1]);

    // A team made with only the public address.
    sqlx::query("DELETE FROM team_invite_link WHERE team_id = $1")
        .bind(TEAM_1)
        .execute(&pool)
        .await?;
    assert_eq!(set_link().await?, [1]);

    assert_eq!(set_link().await?, [2]);
    Ok(())
}
