//! Who the routers' tests are called by.

use axum::http::{Request, header};
use entity_access_core::{
    models::{
        AccessError, AccessLevel, BotAccessScope, BotId, CallChannelInfo, EntityAccessReceipt,
        EntityPermission, EntityType, RequiredPermission, TeamRole, UserTeamInfo,
    },
    ports::EntityAccessService,
};
use model_user::UserContext;
use rootcause::Report;
use rox_authorization_core::{
    models::{
        CredentialOrigin, InternalIdentityClaims, RoxAuthorizationError, ValidatedCredential,
    },
    ports::RoxAuthorizationService,
};
use rox_user_id::{
    lowercased::Lowercase,
    user_id::{RoxUserId, RoxUserIdStr},
};

pub(crate) const USER_ID: &str = "macro|owner@example.com";
pub(crate) const TEAM_ID: uuid::Uuid = uuid::Uuid::from_u128(42);

/// `session` is a person's session. The others are the same person's
/// credentials in a program's hands.
#[derive(Clone)]
pub(crate) struct FakeAuthorization;

impl RoxAuthorizationService for FakeAuthorization {
    async fn authorize(&self, _: &str) -> Result<UserContext, Report<RoxAuthorizationError>> {
        Ok(UserContext {
            user_id: USER_ID.to_owned(),
            fusion_user_id: "fusion-user-id".to_owned(),
            organization_id: None,
            permissions: None,
        })
    }

    async fn authorize_identity(
        &self,
        jwt: &str,
    ) -> Result<ValidatedCredential, Report<RoxAuthorizationError>> {
        let mut credential = ValidatedCredential::session(self.authorize(jwt).await?);
        match jwt {
            "session" => {}
            "agent" => {
                credential.origin = CredentialOrigin::RoxApiJwt;
                credential.identity.agent_id = Some(bot_id::ROX_AI_BOT_ID);
            }
            "sdk" => credential.origin = CredentialOrigin::RoxApiJwt,
            "key" => credential.origin = CredentialOrigin::UserApiKey,
            _ => return Err(Report::new(RoxAuthorizationError::InvalidCredentials)),
        }
        Ok(credential)
    }

    async fn authorize_internal(
        &self,
        _: &str,
        _: InternalIdentityClaims,
    ) -> Result<Option<UserContext>, Report<RoxAuthorizationError>> {
        Err(Report::new(RoxAuthorizationError::InvalidCredentials))
    }
}

/// The caller's only team is [`TEAM_ID`], where they have this role.
#[derive(Clone)]
pub(crate) struct FakeEntityAccessService(pub(crate) TeamRole);

impl EntityAccessService for FakeEntityAccessService {
    async fn generate_entity_access_receipt<T: RequiredPermission>(
        &self,
        _user_id: &RoxUserId<Lowercase<'_>>,
        _user_org_id: Option<i64>,
        _entity_id: &str,
        _entity_type: EntityType,
    ) -> Result<EntityAccessReceipt<T>, AccessError> {
        panic!("unexpected generate_entity_access_receipt call")
    }

    async fn generate_bot_entity_access_receipt<T: RequiredPermission>(
        &self,
        _bot_id: BotId,
        _scope: BotAccessScope,
        _entity_id: &str,
        _entity_type: EntityType,
    ) -> Result<EntityAccessReceipt<T>, AccessError> {
        panic!("unexpected generate_bot_entity_access_receipt call")
    }

    async fn get_access_level(
        &self,
        _user_id: Option<&RoxUserId<Lowercase<'_>>>,
        _entity_id: &str,
        _entity_type: EntityType,
    ) -> Result<Option<AccessLevel>, AccessError> {
        panic!("unexpected get_access_level call")
    }

    async fn check_access(
        &self,
        _user_id: Option<&RoxUserId<Lowercase<'_>>>,
        _entity_id: &str,
        _entity_type: EntityType,
        _required_level: AccessLevel,
    ) -> Result<AccessLevel, AccessError> {
        panic!("unexpected check_access call")
    }

    async fn check_public_access(
        &self,
        _entity_id: &str,
        _entity_type: EntityType,
        _required_level: AccessLevel,
    ) -> Result<AccessLevel, AccessError> {
        panic!("unexpected check_public_access call")
    }

    async fn get_entity_permission(
        &self,
        _user_id: Option<&RoxUserId<Lowercase<'_>>>,
        _entity_id: &str,
        _entity_type: EntityType,
        _user_org_id: Option<i64>,
    ) -> Result<EntityPermission, AccessError> {
        panic!("unexpected get_entity_permission call")
    }

    async fn get_crm_entity_permission_with_team(
        &self,
        _user_id: Option<&RoxUserId<Lowercase<'_>>>,
        _entity_id: &str,
        _entity_type: EntityType,
    ) -> Result<(EntityPermission, uuid::Uuid, TeamRole), AccessError> {
        panic!("unexpected get_crm_entity_permission_with_team call")
    }

    async fn get_users_by_entity(
        &self,
        _entity_id: &str,
        _entity_type: EntityType,
    ) -> Result<Vec<RoxUserIdStr<'static>>, AccessError> {
        panic!("unexpected get_users_by_entity call")
    }

    async fn get_call_channel(
        &self,
        _call_id: &uuid::Uuid,
    ) -> Result<Option<CallChannelInfo>, AccessError> {
        panic!("unexpected get_call_channel call")
    }

    async fn get_call_channel_by_channel_id(
        &self,
        _channel_id: &uuid::Uuid,
    ) -> Result<Option<CallChannelInfo>, AccessError> {
        panic!("unexpected get_call_channel_by_channel_id call")
    }

    async fn get_user_team(
        &self,
        _user_id: &RoxUserId<Lowercase<'_>>,
    ) -> Result<Option<UserTeamInfo>, AccessError> {
        Ok(Some(UserTeamInfo {
            team_id: TEAM_ID,
            role: self.0,
        }))
    }
}

pub(crate) fn get_as(credential: &str, uri: &str) -> axum::http::request::Builder {
    Request::get(uri).header(header::AUTHORIZATION, format!("Bearer {credential}"))
}
