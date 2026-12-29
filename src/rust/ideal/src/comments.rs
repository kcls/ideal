//! Public comments on an idea, one reply level deep: a reply to a reply
//! hangs off the thread's root comment.
//!
//! Authors edit and delete their own comments (deleting is soft). A
//! deleted comment, or a hidden one (`moderation.rs`) for anyone but a
//! moderator, shows as an empty placeholder while it has visible replies,
//! so the thread still reads, and is left out otherwise.

use std::collections::HashSet;
use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, Utc};
use odo_client::error::{ApiResult, LocalError, LocalResult};
use sea_orm::{
    ActiveModelTrait, ActiveValue::Set, ColumnTrait, EntityTrait, QueryFilter, QueryOrder,
    TransactionTrait,
};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::caller::{self, Caller};
use crate::entity::comment;
use crate::ideas::{self, Done};
use crate::lookup::{self, UserRef};
use crate::moderation::{self, Moderation};
use crate::time::utc;
use crate::{AppState, form, notify, perms};

pub const BODY_MAX: usize = 4000;

#[derive(Serialize, ToSchema, Debug, PartialEq)]
pub struct CommentRow {
    pub id: i32,
    /// The thread's root comment; null for a root.
    pub parent_id: Option<i32>,
    /// Null on a placeholder.
    pub author: Option<UserRef>,
    /// Null on a placeholder.
    pub body: Option<String>,
    pub created_at: DateTime<Utc>,
    pub edited_at: Option<DateTime<Utc>>,
    pub deleted: bool,
    /// Hidden by a moderator. Moderators still see the body.
    pub hidden: bool,
    /// Why it is hidden; moderators only.
    pub moderation: Option<Moderation>,
    /// Whether the caller may edit or delete it.
    pub can_edit: bool,
}

#[derive(Serialize, ToSchema)]
pub struct CommentList {
    /// Oldest first; replies follow in the same order, under `parent_id`.
    pub rows: Vec<CommentRow>,
}

/// What `viewer` sees of `comments` (oldest first): the rule in the module
/// comment. Author names are filled in afterwards.
fn view(
    comments: Vec<comment::Model>,
    viewer: Uuid,
    sees_hidden: bool,
) -> Vec<(comment::Model, bool)> {
    let shown =
        |c: &comment::Model| c.deleted_at.is_none() && (c.hidden_at.is_none() || sees_hidden);
    let parents_with_visible_replies: HashSet<i32> = comments
        .iter()
        .filter(|c| shown(c))
        .filter_map(|c| c.parent_id)
        .collect();
    comments
        .into_iter()
        .filter_map(|c| {
            if shown(&c) {
                let mine = c.author_uuid == viewer && c.hidden_at.is_none();
                Some((c, mine))
            } else if parents_with_visible_replies.contains(&c.id) {
                Some((c, false))
            } else {
                None
            }
        })
        .collect()
}

fn row(
    c: comment::Model,
    can_edit: bool,
    sees_hidden: bool,
    names: &std::collections::HashMap<Uuid, String>,
) -> CommentRow {
    let deleted = c.deleted_at.is_some();
    let hidden = c.hidden_at.is_some();
    let placeholder = deleted || (hidden && !sees_hidden);
    let moderation = if sees_hidden && !deleted {
        moderation::of(
            c.hidden_at,
            c.hidden_by,
            c.hidden_reason.as_deref(),
            c.hidden_note.as_deref(),
            names,
        )
    } else {
        None
    };
    CommentRow {
        id: c.id,
        parent_id: c.parent_id,
        author: (!placeholder).then(|| lookup::user_ref(names, c.author_uuid)),
        body: (!placeholder).then_some(c.body),
        created_at: utc(c.created_at),
        edited_at: c.edited_at.map(utc),
        deleted,
        hidden,
        moderation,
        can_edit,
    }
}

#[derive(Deserialize, ToSchema)]
pub struct ListCommentsRequest {
    pub idea_id: i32,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/comment/list",
    request_body = ListCommentsRequest,
    responses((status = 200, body = CommentList, description = "An idea's comments")),
    security(("bearer" = [])),
    tag = "comments"
)]
pub async fn list_comments(
    State(state): State<Arc<AppState>>,
    Json(req): Json<ListCommentsRequest>,
) -> ApiResult<Json<CommentList>> {
    let Caller { uuid } = caller::authorize(&state, perms::ACCESS).await?;
    let sees_hidden = caller::has_perm(&state, perms::MODERATE).await?;
    ideas::find_visible(&state.db, req.idea_id, sees_hidden).await?;

    let comments = comment::Entity::find()
        .filter(comment::Column::IdeaId.eq(req.idea_id))
        .order_by_asc(comment::Column::CreatedAt)
        .order_by_asc(comment::Column::Id)
        .all(&state.db)
        .await?;
    let shown = view(comments, uuid, sees_hidden);
    let people: Vec<Uuid> = shown
        .iter()
        .flat_map(|(c, _)| [Some(c.author_uuid), c.hidden_by])
        .flatten()
        .collect();
    let names = lookup::names(&state, people).await;
    Ok(Json(CommentList {
        rows: shown
            .into_iter()
            .map(|(c, can_edit)| row(c, can_edit, sees_hidden, &names))
            .collect(),
    }))
}

#[derive(Deserialize, ToSchema)]
pub struct CreateCommentRequest {
    pub idea_id: i32,
    pub body: String,
    /// The comment replied to. A reply to a reply joins its root's thread.
    #[serde(default)]
    pub parent_id: Option<i32>,
}

/// The root a reply to `parent` joins: the parent itself, or its root.
fn thread_root(parent: &comment::Model) -> i32 {
    parent.parent_id.unwrap_or(parent.id)
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/comment/create",
    request_body = CreateCommentRequest,
    responses((status = 200, body = CommentRow, description = "The new comment; its author now follows the idea")),
    security(("bearer" = [])),
    tag = "comments"
)]
pub async fn create_comment(
    State(state): State<Arc<AppState>>,
    Json(req): Json<CreateCommentRequest>,
) -> ApiResult<Json<CommentRow>> {
    let Caller { uuid } = caller::authorize(&state, perms::IDEA_WRITE).await?;
    let body = form::required(&req.body, "body", 1, BODY_MAX)?;
    ideas::visible(&state, req.idea_id).await?;

    let parent_id = match req.parent_id {
        None => None,
        Some(pid) => {
            let parent = comment::Entity::find_by_id(pid)
                .one(&state.db)
                .await?
                .filter(|p| {
                    p.idea_id == req.idea_id && p.deleted_at.is_none() && p.hidden_at.is_none()
                })
                .ok_or_else(|| {
                    LocalError::invalid_input("parent_id is not a comment on this idea")
                })?;
            Some(thread_root(&parent))
        }
    };

    let txn = state.db.begin().await?;
    let c = comment::ActiveModel {
        idea_id: Set(req.idea_id),
        parent_id: Set(parent_id),
        author_uuid: Set(uuid),
        body: Set(body),
        ..Default::default()
    }
    .insert(&txn)
    .await?;
    ideas::follow(&txn, req.idea_id, uuid).await?;
    txn.commit().await?;
    notify::send(
        &state,
        req.idea_id,
        uuid,
        notify::Event::Comment {
            body: c.body.clone(),
        },
    );

    let names = lookup::names(&state, [uuid]).await;
    Ok(Json(row(c, true, false, &names)))
}

/// The caller's own live comment, for an edit or delete.
async fn own_comment(state: &AppState, id: i32, caller: Uuid) -> LocalResult<comment::Model> {
    let c = comment::Entity::find_by_id(id)
        .one(&state.db)
        .await?
        .filter(|c| c.deleted_at.is_none())
        .ok_or_else(|| LocalError::not_found("comment"))?;
    // The idea must still be visible to the caller.
    ideas::visible(state, c.idea_id).await?;
    if c.author_uuid != caller {
        return Err(LocalError::permission_denied(
            "change another user's comment",
            None,
        ));
    }
    if c.hidden_at.is_some() {
        return Err(LocalError::conflict(
            "COMMENT_HIDDEN",
            None,
            "A moderator has hidden this comment, so it can't be changed.",
        ));
    }
    Ok(c)
}

#[derive(Deserialize, ToSchema)]
pub struct UpdateCommentRequest {
    pub id: i32,
    pub body: String,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/comment/update",
    request_body = UpdateCommentRequest,
    responses((status = 200, body = CommentRow, description = "The comment, as saved and marked edited")),
    security(("bearer" = [])),
    tag = "comments"
)]
pub async fn update_comment(
    State(state): State<Arc<AppState>>,
    Json(req): Json<UpdateCommentRequest>,
) -> ApiResult<Json<CommentRow>> {
    let Caller { uuid } = caller::authorize(&state, perms::IDEA_WRITE).await?;
    let body = form::required(&req.body, "body", 1, BODY_MAX)?;
    let c = own_comment(&state, req.id, uuid).await?;

    // Only its author writes a comment, so the last write wins.
    let c = if c.body == body {
        c
    } else {
        let mut active: comment::ActiveModel = c.into();
        active.body = Set(body);
        active.edited_at = Set(Some(Utc::now().into()));
        active.update(&state.db).await?
    };
    let names = lookup::names(&state, [uuid]).await;
    Ok(Json(row(c, true, false, &names)))
}

#[derive(Deserialize, ToSchema)]
pub struct CommentId {
    pub id: i32,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/comment/delete",
    request_body = CommentId,
    responses((status = 200, body = Done, description = "Deleted; its replies stay")),
    security(("bearer" = [])),
    tag = "comments"
)]
pub async fn delete_comment(
    State(state): State<Arc<AppState>>,
    Json(req): Json<CommentId>,
) -> ApiResult<Json<Done>> {
    let Caller { uuid } = caller::authorize(&state, perms::IDEA_WRITE).await?;
    let c = own_comment(&state, req.id, uuid).await?;
    let mut active: comment::ActiveModel = c.into();
    active.deleted_at = Set(Some(Utc::now().into()));
    active.deleted_by = Set(Some(uuid));
    active.update(&state.db).await?;
    Ok(Json(Done { success: true }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn c(
        id: i32,
        parent: Option<i32>,
        author: u128,
        deleted: bool,
        hidden: bool,
    ) -> comment::Model {
        let t = Utc
            .with_ymd_and_hms(2026, 11, 25, 12, 0, id as u32)
            .unwrap()
            .into();
        comment::Model {
            id,
            idea_id: 1,
            parent_id: parent,
            author_uuid: Uuid::from_u128(author),
            body: format!("comment {id}"),
            edited_at: None,
            hidden_at: hidden.then_some(t),
            hidden_by: hidden.then(|| Uuid::from_u128(9)),
            hidden_reason: hidden.then(|| "spam".into()),
            hidden_note: None,
            deleted_at: deleted.then_some(t),
            deleted_by: deleted.then(|| Uuid::from_u128(author)),
            created_at: t,
            updated_at: t,
        }
    }

    fn ids(v: &[(comment::Model, bool)]) -> Vec<(i32, bool)> {
        v.iter().map(|(c, mine)| (c.id, *mine)).collect()
    }

    #[test]
    fn placeholders_stay_only_for_threads_with_visible_replies() {
        let me = Uuid::from_u128(1);
        let all = vec![
            c(1, None, 1, false, false),
            c(2, None, 2, true, false), // deleted, with a reply: placeholder
            c(3, Some(2), 2, false, false),
            c(4, None, 2, true, false), // deleted, no replies: gone
            c(5, None, 2, false, true), // hidden, with a reply
            c(6, Some(5), 1, false, false),
            c(7, None, 2, false, true), // hidden, no replies
        ];
        assert_eq!(
            ids(&view(all.clone(), me, false)),
            vec![(1, true), (2, false), (3, false), (5, false), (6, true)]
        );
        // A moderator sees hidden comments, but can't edit others'.
        assert_eq!(
            ids(&view(all, me, true)),
            vec![
                (1, true),
                (2, false),
                (3, false),
                (5, false),
                (6, true),
                (7, false)
            ]
        );
    }

    #[test]
    fn placeholders_carry_no_author_or_body() {
        let names = std::collections::HashMap::new();
        let r = row(c(2, None, 2, true, false), false, false, &names);
        assert!(r.deleted && r.author.is_none() && r.body.is_none());
        let r = row(c(5, None, 2, false, true), false, false, &names);
        assert!(r.hidden && r.body.is_none());
        assert!(r.moderation.is_none(), "nor why, for anyone but moderators");
        let r = row(c(5, None, 2, false, true), false, true, &names);
        assert_eq!(r.body.as_deref(), Some("comment 5"), "moderators see it");
        assert_eq!(r.moderation.unwrap().reason, "spam", "and why");
    }

    #[test]
    fn a_reply_to_a_reply_joins_the_root() {
        assert_eq!(thread_root(&c(1, None, 1, false, false)), 1);
        assert_eq!(thread_root(&c(3, Some(1), 1, false, false)), 1);
    }
}
