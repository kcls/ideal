//! The caller: who they are, what IdeaL lets them do, their preferences.

use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use odo_client::error::{ApiResult, LocalResult};
use sea_orm::sea_query::OnConflict;
use sea_orm::{ActiveValue::Set, EntityTrait, prelude::*};
use serde::{Deserialize, Serialize};
use tracing::warn;
use utoipa::ToSchema;

use crate::caller::{self, Caller};
use crate::entity::user_pref;
use crate::{AppState, clock, perms};

#[derive(Serialize, ToSchema)]
pub struct MeResponse {
    pub user_uuid: Uuid,
    /// From odo-auth; null when it couldn't be looked up.
    pub display_name: Option<String>,
    /// The IdeaL permissions the caller holds (`ideal.*`), for the UI to
    /// show what applies. The API checks each one itself.
    pub permissions: Vec<String>,
    pub preferences: Preferences,
    /// The organisation's IANA time zone, which "today" and due dates
    /// use: for showing dates as the API reckons them.
    pub time_zone: String,
}

#[derive(Serialize, Deserialize, ToSchema, Clone, Debug, PartialEq, Eq)]
pub struct Preferences {
    /// Send IdeaL's notifications by email as well as in the app.
    pub email_notifications: bool,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            email_notifications: true,
        }
    }
}

impl From<user_pref::Model> for Preferences {
    fn from(row: user_pref::Model) -> Self {
        Self {
            email_notifications: row.email_notifications,
        }
    }
}

/// The caller's preferences: their row, or the defaults if they have
/// never changed one.
pub async fn preferences(db: &DatabaseConnection, user: Uuid) -> LocalResult<Preferences> {
    Ok(user_pref::Entity::find_by_id(user)
        .one(db)
        .await?
        .map(Preferences::from)
        .unwrap_or_default())
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/me/get",
    responses((status = 200, body = MeResponse, description = "The caller, their IdeaL permissions and preferences")),
    security(("bearer" = [])),
    tag = "me"
)]
pub async fn get_me(State(state): State<Arc<AppState>>) -> ApiResult<Json<MeResponse>> {
    let Caller { uuid } = caller::authorize(&state, perms::ACCESS).await?;

    // A display name is decoration: a lookup failure leaves it null
    // rather than failing the call.
    let display_name = match state
        .auth_client
        .fetch_display_names_by_uuid(&[uuid], false)
        .await
    {
        Ok(mut names) => names.remove(&uuid),
        Err(e) => {
            warn!(error = %e, "display name lookup failed");
            None
        }
    };

    let mut permissions = Vec::new();
    for perm in perms::ALL {
        if caller::has_perm(&state, perm).await? {
            permissions.push(String::from(*perm));
        }
    }

    Ok(Json(MeResponse {
        user_uuid: uuid,
        display_name,
        permissions,
        preferences: preferences(&state.db, uuid).await?,
        time_zone: clock::zone(&state).await?.name().to_string(),
    }))
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/me/preferences/update",
    request_body = Preferences,
    responses((status = 200, body = Preferences, description = "The caller's preferences, as saved")),
    security(("bearer" = [])),
    tag = "me"
)]
pub async fn update_preferences(
    State(state): State<Arc<AppState>>,
    Json(prefs): Json<Preferences>,
) -> ApiResult<Json<Preferences>> {
    let Caller { uuid } = caller::authorize(&state, perms::ACCESS).await?;

    // Preferences are the caller's own, so the last write wins; no
    // concurrency check.
    user_pref::Entity::insert(user_pref::ActiveModel {
        user_uuid: Set(uuid),
        email_notifications: Set(prefs.email_notifications),
        ..Default::default()
    })
    .on_conflict(
        OnConflict::column(user_pref::Column::UserUuid)
            .update_column(user_pref::Column::EmailNotifications)
            .to_owned(),
    )
    .exec(&state.db)
    .await?;

    Ok(Json(preferences(&state.db, uuid).await?))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn email_notifications_are_on_until_turned_off() {
        assert!(Preferences::default().email_notifications);
    }
}
