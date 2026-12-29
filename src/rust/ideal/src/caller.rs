//! Who is calling, and what they may do.
//!
//! Every handler starts with `authorize(&state, perms::X)`: the odo
//! permission check at the root org unit (grants are `min_depth` 0, so a
//! role held anywhere counts), then the caller's identity. IdeaL keeps no
//! copy of the user: names come from odo-auth when needed.

use odo_client::context::RequestContext;
use odo_client::error::{LocalError, LocalResult};
use uuid::Uuid;

use crate::AppState;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Caller {
    /// The odo user's stable uuid (the JWT's `sub_uuid`).
    pub uuid: Uuid,
}

/// Refuse unless the caller holds `perm`; then return who they are.
pub async fn authorize(state: &AppState, perm: &str) -> LocalResult<Caller> {
    state
        .auth_client
        .permission_required_uuid(perm, None)
        .await?;
    current()
}

/// Whether the caller holds `perm`, for a handler that changes what it
/// does rather than refusing.
pub async fn has_perm(state: &AppState, perm: &str) -> LocalResult<bool> {
    state.auth_client.user_has_permission_uuid(perm, None).await
}

/// The authenticated caller. Use `authorize` unless the permission has
/// already been checked.
pub fn current() -> LocalResult<Caller> {
    RequestContext::user_uuid()
        .map(|uuid| Caller { uuid })
        .ok_or_else(LocalError::unauthenticated)
}
