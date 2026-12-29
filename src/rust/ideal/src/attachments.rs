//! Files attached to an idea. The browser uploads to odo-asset
//! (`entity_type: "idea"`, which routes to the `ideal/ideas` directory);
//! IdeaL then attaches the file by its uuid, after checking with odo-asset
//! that the caller uploaded it there. The bytes stay in odo-asset.
//!
//! Attachments change under the same rule as the idea's fields: its author
//! while it is Submitted, a director at any time. Removing one is soft;
//! the file stays in odo-asset.

use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use odo_client::client::FileUploadMetadata;
use odo_client::error::{ApiResult, LocalError, LocalResult};
use sea_orm::{
    ActiveModelTrait, ActiveValue::Set, ColumnTrait, EntityTrait, PaginatorTrait, QueryFilter,
    TransactionTrait,
};
use serde::Deserialize;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::caller::{self, Caller};
use crate::entity::attachment;
use crate::ideas::{self, AttachmentRow, Done};
use crate::lookup;
use crate::time::utc;
use crate::{AppState, events, perms};

/// Where odo-asset puts idea uploads (the odo registration's `asset.directory`).
pub const IDEA_DIRECTORY: &str = "ideal/ideas/";
pub const MAX_PER_IDEA: u64 = 10;

/// The file is one `caller` uploaded into IdeaL's idea directory.
fn check_upload(file: &FileUploadMetadata, caller: Uuid) -> LocalResult<()> {
    if file.uploaded_by_uuid != Some(caller) {
        return Err(LocalError::invalid_input(
            "file_uuid is not a file you uploaded",
        ));
    }
    if !file
        .relative_path
        .trim_start_matches('/')
        .starts_with(IDEA_DIRECTORY)
    {
        return Err(LocalError::invalid_input(
            "file_uuid was not uploaded as an idea attachment (entity_type \"idea\")",
        ));
    }
    Ok(())
}

#[derive(Deserialize, ToSchema)]
pub struct AddAttachmentRequest {
    pub idea_id: i32,
    /// The uuid odo-asset returned for the upload.
    pub file_uuid: Uuid,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/attachment/add",
    request_body = AddAttachmentRequest,
    responses(
        (status = 200, body = AttachmentRow, description = "The attachment"),
        (status = 409, description = "ATTACHMENT_EXISTS, TOO_MANY_ATTACHMENTS, or IDEA_LOCKED"),
    ),
    security(("bearer" = [])),
    tag = "attachments"
)]
pub async fn add_attachment(
    State(state): State<Arc<AppState>>,
    Json(req): Json<AddAttachmentRequest>,
) -> ApiResult<Json<AttachmentRow>> {
    let Caller { uuid } = caller::authorize(&state, perms::IDEA_WRITE).await?;
    let is_director = caller::has_perm(&state, perms::REVIEW_MANAGE).await?;
    let idea = ideas::visible(&state, req.idea_id).await?;
    ideas::require_edit(&idea, uuid, is_director)?;

    // Asked as the caller: odo-asset leaves out files they can't read.
    let file = state
        .asset_client
        .get_files_by_uuid(&[req.file_uuid])
        .await?
        .into_iter()
        .next()
        .ok_or_else(|| LocalError::invalid_input("file_uuid is not a known file"))?;
    check_upload(&file, uuid)?;

    let txn = state.db.begin().await?;
    if attachment::Entity::find()
        .filter(attachment::Column::FileUuid.eq(req.file_uuid))
        .count(&txn)
        .await?
        > 0
    {
        return Err(LocalError::conflict(
            "ATTACHMENT_EXISTS",
            Some("file_uuid"),
            "That file is already attached.",
        )
        .into());
    }
    let attached = attachment::Entity::find()
        .filter(attachment::Column::IdeaId.eq(req.idea_id))
        .filter(attachment::Column::DeletedAt.is_null())
        .count(&txn)
        .await?;
    if attached >= MAX_PER_IDEA {
        return Err(LocalError::conflict(
            "TOO_MANY_ATTACHMENTS",
            None,
            format!("An idea can have at most {MAX_PER_IDEA} attachments."),
        )
        .into());
    }
    let a = attachment::ActiveModel {
        idea_id: Set(req.idea_id),
        file_uuid: Set(req.file_uuid),
        filename: Set(file.file_name.clone()),
        content_type: Set(file
            .file_type
            .clone()
            .unwrap_or_else(|| "application/octet-stream".into())),
        size_bytes: Set(file.file_size.map(i64::from).unwrap_or(0)),
        uploaded_by: Set(uuid),
        ..Default::default()
    }
    .insert(&txn)
    .await?;
    events::record(
        &txn,
        req.idea_id,
        events::ATTACHMENT_ADDED,
        Some(uuid),
        Some(serde_json::json!({ "attachment_id": a.id, "filename": a.filename })),
    )
    .await?;
    txn.commit().await?;

    let names = lookup::names(&state, [uuid]).await;
    Ok(Json(AttachmentRow {
        id: a.id,
        file_uuid: a.file_uuid,
        filename: a.filename,
        content_type: a.content_type,
        size_bytes: a.size_bytes,
        uploaded_by: lookup::user_ref(&names, uuid),
        created_at: utc(a.created_at),
    }))
}

#[derive(Deserialize, ToSchema)]
pub struct AttachmentId {
    pub id: i32,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/attachment/remove",
    request_body = AttachmentId,
    responses((status = 200, body = Done, description = "Removed from the idea; the file stays in odo-asset")),
    security(("bearer" = [])),
    tag = "attachments"
)]
pub async fn remove_attachment(
    State(state): State<Arc<AppState>>,
    Json(req): Json<AttachmentId>,
) -> ApiResult<Json<Done>> {
    let Caller { uuid } = caller::authorize(&state, perms::IDEA_WRITE).await?;
    let is_director = caller::has_perm(&state, perms::REVIEW_MANAGE).await?;
    let a = attachment::Entity::find_by_id(req.id)
        .one(&state.db)
        .await?
        .filter(|a| a.deleted_at.is_none())
        .ok_or_else(|| LocalError::not_found("attachment"))?;
    let idea = ideas::visible(&state, a.idea_id).await?;
    ideas::require_edit(&idea, uuid, is_director)?;

    let txn = state.db.begin().await?;
    let (idea_id, filename) = (a.idea_id, a.filename.clone());
    let mut active: attachment::ActiveModel = a.into();
    active.deleted_at = Set(Some(chrono::Utc::now().into()));
    active.deleted_by = Set(Some(uuid));
    active.update(&txn).await?;
    events::record(
        &txn,
        idea_id,
        events::ATTACHMENT_REMOVED,
        Some(uuid),
        Some(serde_json::json!({ "attachment_id": req.id, "filename": filename })),
    )
    .await?;
    txn.commit().await?;
    Ok(Json(Done { success: true }))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(path: &str, by: Option<Uuid>) -> FileUploadMetadata {
        FileUploadMetadata {
            id: 1,
            uuid: Uuid::from_u128(7),
            file_name: "plan.pdf".into(),
            file_type: Some("application/pdf".into()),
            file_size: Some(1024),
            storage_path: format!("/data/{path}"),
            relative_path: path.into(),
            uploaded_by: 1,
            uploaded_by_uuid: by,
            uploaded_at: "2026-11-25T12:00:00Z".into(),
        }
    }

    #[test]
    fn only_the_callers_own_idea_uploads_attach() {
        let me = Uuid::from_u128(1);
        assert!(check_upload(&file("ideal/ideas/x.pdf", Some(me)), me).is_ok());
        assert!(check_upload(&file("/ideal/ideas/x.pdf", Some(me)), me).is_ok());
        assert!(check_upload(&file("ideal/ideas/x.pdf", Some(Uuid::from_u128(2))), me).is_err());
        assert!(check_upload(&file("ideal/ideas/x.pdf", None), me).is_err());
        assert!(check_upload(&file("ideal/categories/x.png", Some(me)), me).is_err());
        assert!(check_upload(&file("current/photos/x.jpg", Some(me)), me).is_err());
    }
}
