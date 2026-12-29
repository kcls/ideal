pub mod attachments;
pub mod caller;
pub mod clock;
pub mod comments;
pub mod departments;
pub mod documents;
pub mod entity;
pub mod events;
pub mod form;
pub mod ideas;
pub mod lookup;
pub mod me;
pub mod moderation;
pub mod notify;
pub mod perms;
pub mod reference;
#[cfg(test)]
mod registration;
pub mod review;
pub mod routing;
pub mod settings;
pub mod stage;
pub mod time;
pub mod timeline;
pub mod workflow;

use odo_client::auth::TokenManager;
use odo_client::client::{AssetServiceClient, AuthServiceClient, OrgServiceClient};
use odo_service::health::HasDatabase;
use odo_service::middleware::HasTokenManager;
use sea_orm::DatabaseConnection;
use tokio::sync::OnceCell;
use uuid::Uuid;

pub struct AppState {
    pub db: DatabaseConnection,
    pub tokens: TokenManager,
    pub auth_client: AuthServiceClient,
    pub org_client: OrgServiceClient,
    pub asset_client: AssetServiceClient,
    /// The root org unit (`lookup::root_unit`), fetched on first use.
    pub root_unit: OnceCell<Uuid>,
    /// The organisation's time zone (`clock::zone`), fetched on first use.
    pub time_zone: OnceCell<chrono_tz::Tz>,
    /// The zone when the root org unit has none (`IDEAL_TIME_ZONE`).
    pub fallback_time_zone: chrono_tz::Tz,
    pub notifier: notify::Notifier,
}

impl HasTokenManager for AppState {
    fn token_manager(&self) -> &TokenManager {
        &self.tokens
    }
}

impl HasDatabase for AppState {
    fn db(&self) -> &DatabaseConnection {
        &self.db
    }
}
