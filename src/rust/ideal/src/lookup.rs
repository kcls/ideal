//! Names and labels from Odo, for decorating responses. IdeaL stores only
//! uuids (users, org units); everything shown about them is looked up
//! here, in batches, at read time.
//!
//! A failed lookup is decoration lost, not a failed request: callers get
//! an empty map and show what they have.

use std::collections::HashMap;

use odo_client::error::{LocalError, LocalResult};
use serde::Serialize;
use tracing::warn;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::AppState;

/// A user, as a response shows one.
#[derive(Serialize, ToSchema, Clone, Debug, PartialEq, Eq)]
pub struct UserRef {
    pub uuid: Uuid,
    /// From odo-auth; null when it couldn't be looked up.
    pub display_name: Option<String>,
}

/// An org unit, as a response shows one.
#[derive(Serialize, ToSchema, Clone, Debug, PartialEq, Eq)]
pub struct OrgUnitRef {
    pub uuid: Uuid,
    /// From odo-org; null when it couldn't be looked up.
    pub label: Option<String>,
    /// The root unit: an idea's area of impact is then system-wide.
    pub is_root: bool,
}

/// Display names for `uuids`, including deleted users (their ideas and
/// comments stay).
pub async fn names(
    state: &AppState,
    uuids: impl IntoIterator<Item = Uuid>,
) -> HashMap<Uuid, String> {
    let mut uuids: Vec<Uuid> = uuids.into_iter().collect();
    uuids.sort_unstable();
    uuids.dedup();
    match state
        .auth_client
        .fetch_display_names_by_uuid(&uuids, true)
        .await
    {
        Ok(names) => names,
        Err(e) => {
            warn!(error = %e, count = uuids.len(), "display name lookup failed");
            HashMap::new()
        }
    }
}

pub fn user_ref(names: &HashMap<Uuid, String>, uuid: Uuid) -> UserRef {
    UserRef {
        uuid,
        display_name: names.get(&uuid).cloned(),
    }
}

/// Labels for `uuids`.
pub async fn labels(
    state: &AppState,
    uuids: impl IntoIterator<Item = Uuid>,
) -> HashMap<Uuid, String> {
    let mut uuids: Vec<Uuid> = uuids.into_iter().collect();
    uuids.sort_unstable();
    uuids.dedup();
    match state.org_client.fetch_labels_by_uuid(&uuids).await {
        Ok(labels) => labels,
        Err(e) => {
            warn!(error = %e, count = uuids.len(), "org label lookup failed");
            HashMap::new()
        }
    }
}

/// The root org unit's uuid, looked up once per process: the root is
/// seeded with the installation and never moves.
pub async fn root_unit(state: &AppState) -> LocalResult<Uuid> {
    state
        .root_unit
        .get_or_try_init(|| state.org_client.root_uuid())
        .await
        .copied()
}

pub fn org_unit_ref(labels: &HashMap<Uuid, String>, root: Option<Uuid>, uuid: Uuid) -> OrgUnitRef {
    OrgUnitRef {
        uuid,
        label: labels.get(&uuid).cloned(),
        is_root: root == Some(uuid),
    }
}

/// Refuse an org unit odo-org doesn't know, naming the field.
pub async fn require_org_unit(state: &AppState, uuid: Uuid, field: &str) -> LocalResult<()> {
    let found = state.org_client.fetch_labels_by_uuid(&[uuid]).await?;
    if found.contains_key(&uuid) {
        Ok(())
    } else {
        Err(LocalError::invalid_input(format!(
            "{field} is not a known org unit"
        )))
    }
}
