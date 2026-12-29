//! Light moderation (TODO Q1, Q31, Q32): a moderator (`ideal.moderate`)
//! hides an idea or a comment, with a reason, and can restore it.
//!
//! Hidden things disappear for everyone else, their authors included;
//! moderators still see them, marked, with the reason and the note. Every
//! hide and restore goes in the idea's history. A moderator may tell the
//! author of a hide, which gives the reason but never the note.

use std::collections::HashMap;
use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, FixedOffset, Utc};
use odo_client::error::{ApiResult, LocalError, LocalResult};
use sea_orm::{ActiveModelTrait, ActiveValue::Set, EntityTrait, QuerySelect, TransactionTrait};
use serde::{Deserialize, Serialize};
use serde_json::json;
use utoipa::ToSchema;
use uuid::Uuid;

use crate::caller::{self, Caller};
use crate::entity::{comment, idea};
use crate::ideas::{self, Done};
use crate::lookup::{self, UserRef};
use crate::time::utc;
use crate::{AppState, events, form, notify, perms};

/// The reasons a moderator gives, as the database and the API spell them,
/// with the prototype's labels.
pub const REASONS: &[(&str, &str)] = &[
    ("not_appropriate", "Not appropriate"),
    ("off_topic", "Unrelated or not applicable"),
    ("satirical", "Satirical or a joke"),
    ("targeting_individual", "Targets an individual"),
    ("foul_language", "Foul language"),
    ("confidential", "Confidential or private information"),
    ("spam", "Spam or advertising"),
    ("duplicate", "Duplicate"),
    ("other", "Other"),
];

pub const OTHER: &str = "other";
pub const NOTE_MAX: usize = 2000;

/// The reason's label for people; the code itself if it is unknown.
pub fn reason_label(reason: &str) -> &str {
    REASONS
        .iter()
        .find(|(code, _)| *code == reason)
        .map_or(reason, |(_, label)| label)
}

/// Why and by whom something was hidden. Only moderators see it.
#[derive(Serialize, ToSchema, Clone, Debug, PartialEq)]
pub struct Moderation {
    /// One of the reasons (`not_appropriate`, `off_topic`, ...).
    pub reason: String,
    /// The moderator's note, for moderators.
    pub note: Option<String>,
    pub hidden_by: UserRef,
    pub hidden_at: DateTime<Utc>,
}

/// The moderation of a row with these hide fields: none unless it is
/// hidden. `names` holds the moderators' names.
pub fn of(
    hidden_at: Option<DateTime<FixedOffset>>,
    hidden_by: Option<Uuid>,
    reason: Option<&str>,
    note: Option<&str>,
    names: &HashMap<Uuid, String>,
) -> Option<Moderation> {
    Some(Moderation {
        hidden_at: utc(hidden_at?),
        hidden_by: lookup::user_ref(names, hidden_by?),
        reason: reason?.to_string(),
        note: note.map(String::from),
    })
}

#[derive(Deserialize, ToSchema)]
pub struct HideRequest {
    /// The idea's, or the comment's.
    pub id: i32,
    /// One of the reasons (`not_appropriate`, `off_topic`, `satirical`,
    /// `targeting_individual`, `foul_language`, `confidential`, `spam`,
    /// `duplicate`, `other`).
    pub reason: String,
    /// For moderators only; required when the reason is `other`.
    #[serde(default)]
    pub note: Option<String>,
    /// Tell the author it was hidden, and why (the reason, not the note).
    #[serde(default)]
    pub notify_author: bool,
}

#[derive(Deserialize, ToSchema)]
pub struct RestoreRequest {
    /// The idea's, or the comment's.
    pub id: i32,
    /// Why, for the history.
    #[serde(default)]
    pub note: Option<String>,
}

/// A hide's reason and note, after their checks.
#[derive(Debug, PartialEq)]
struct Hide {
    reason: String,
    note: Option<String>,
}

fn check_hide(reason: &str, note: Option<&str>) -> LocalResult<Hide> {
    if !REASONS.iter().any(|(code, _)| *code == reason) {
        return Err(LocalError::invalid_input(format!(
            "reason must be one of {}",
            REASONS
                .iter()
                .map(|(code, _)| *code)
                .collect::<Vec<_>>()
                .join(", ")
        )));
    }
    let note = form::optional(note, "note", NOTE_MAX)?;
    if reason == OTHER && note.is_none() {
        return Err(LocalError::invalid_input(
            "note is required when the reason is other",
        ));
    }
    Ok(Hide {
        reason: reason.to_string(),
        note,
    })
}

fn already_hidden(what: &str) -> LocalError {
    LocalError::conflict(
        "ALREADY_HIDDEN",
        None,
        format!("This {what} is already hidden."),
    )
}

fn not_hidden(what: &str) -> LocalError {
    LocalError::conflict("NOT_HIDDEN", None, format!("This {what} isn't hidden."))
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/idea/hide",
    request_body = HideRequest,
    responses(
        (status = 200, body = Done, description = "Hidden from everyone but moderators"),
        (status = 409, description = "ALREADY_HIDDEN"),
    ),
    security(("bearer" = [])),
    tag = "moderation"
)]
pub async fn hide_idea(
    State(state): State<Arc<AppState>>,
    Json(req): Json<HideRequest>,
) -> ApiResult<Json<Done>> {
    let Caller { uuid } = caller::authorize(&state, perms::MODERATE).await?;
    let hide = check_hide(&req.reason, req.note.as_deref())?;

    let txn = state.db.begin().await?;
    let i = ideas::find_visible_for_update(&txn, req.id, true).await?;
    if i.hidden_at.is_some() {
        return Err(already_hidden("idea").into());
    }
    let mut row: idea::ActiveModel = i.into();
    row.hidden_at = Set(Some(Utc::now().into()));
    row.hidden_by = Set(Some(uuid));
    row.hidden_reason = Set(Some(hide.reason.clone()));
    row.hidden_note = Set(hide.note.clone());
    row.update(&txn).await?;
    events::record_moderation(
        &txn,
        req.id,
        events::IDEA_HIDDEN,
        uuid,
        None,
        hide.note,
        Some(json!({ "reason": hide.reason })),
    )
    .await?;
    txn.commit().await?;

    if req.notify_author {
        notify::send(
            &state,
            req.id,
            uuid,
            notify::Event::IdeaHidden {
                reason: hide.reason,
            },
        );
    }
    Ok(Json(Done { success: true }))
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/idea/restore",
    request_body = RestoreRequest,
    responses(
        (status = 200, body = Done, description = "Visible again"),
        (status = 409, description = "NOT_HIDDEN"),
    ),
    security(("bearer" = [])),
    tag = "moderation"
)]
pub async fn restore_idea(
    State(state): State<Arc<AppState>>,
    Json(req): Json<RestoreRequest>,
) -> ApiResult<Json<Done>> {
    let Caller { uuid } = caller::authorize(&state, perms::MODERATE).await?;
    let note = form::optional(req.note.as_deref(), "note", NOTE_MAX)?;

    let txn = state.db.begin().await?;
    let i = ideas::find_visible_for_update(&txn, req.id, true).await?;
    if i.hidden_at.is_none() {
        return Err(not_hidden("idea").into());
    }
    let mut row: idea::ActiveModel = i.into();
    row.hidden_at = Set(None);
    row.hidden_by = Set(None);
    row.hidden_reason = Set(None);
    row.hidden_note = Set(None);
    row.update(&txn).await?;
    events::record_moderation(&txn, req.id, events::IDEA_RESTORED, uuid, None, note, None).await?;
    txn.commit().await?;
    Ok(Json(Done { success: true }))
}

/// A live comment on an idea the moderator can see, locked for the rest
/// of the transaction.
async fn comment_for_update(
    txn: &sea_orm::DatabaseTransaction,
    id: i32,
) -> LocalResult<comment::Model> {
    let c = comment::Entity::find_by_id(id)
        .lock_exclusive()
        .one(txn)
        .await?
        .filter(|c| c.deleted_at.is_none())
        .ok_or_else(|| LocalError::not_found("comment"))?;
    ideas::find_visible(txn, c.idea_id, true).await?;
    Ok(c)
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/comment/hide",
    request_body = HideRequest,
    responses(
        (status = 200, body = Done, description = "Hidden: a placeholder for everyone but moderators while it has replies"),
        (status = 409, description = "ALREADY_HIDDEN"),
    ),
    security(("bearer" = [])),
    tag = "moderation"
)]
pub async fn hide_comment(
    State(state): State<Arc<AppState>>,
    Json(req): Json<HideRequest>,
) -> ApiResult<Json<Done>> {
    let Caller { uuid } = caller::authorize(&state, perms::MODERATE).await?;
    let hide = check_hide(&req.reason, req.note.as_deref())?;

    let txn = state.db.begin().await?;
    let c = comment_for_update(&txn, req.id).await?;
    if c.hidden_at.is_some() {
        return Err(already_hidden("comment").into());
    }
    let (idea_id, author, body) = (c.idea_id, c.author_uuid, c.body.clone());
    let mut row: comment::ActiveModel = c.into();
    row.hidden_at = Set(Some(Utc::now().into()));
    row.hidden_by = Set(Some(uuid));
    row.hidden_reason = Set(Some(hide.reason.clone()));
    row.hidden_note = Set(hide.note.clone());
    row.update(&txn).await?;
    events::record_moderation(
        &txn,
        idea_id,
        events::COMMENT_HIDDEN,
        uuid,
        Some(req.id),
        hide.note,
        Some(json!({ "reason": hide.reason })),
    )
    .await?;
    txn.commit().await?;

    if req.notify_author {
        notify::send(
            &state,
            idea_id,
            uuid,
            notify::Event::CommentHidden {
                author,
                reason: hide.reason,
                body,
            },
        );
    }
    Ok(Json(Done { success: true }))
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/comment/restore",
    request_body = RestoreRequest,
    responses(
        (status = 200, body = Done, description = "Visible again"),
        (status = 409, description = "NOT_HIDDEN"),
    ),
    security(("bearer" = [])),
    tag = "moderation"
)]
pub async fn restore_comment(
    State(state): State<Arc<AppState>>,
    Json(req): Json<RestoreRequest>,
) -> ApiResult<Json<Done>> {
    let Caller { uuid } = caller::authorize(&state, perms::MODERATE).await?;
    let note = form::optional(req.note.as_deref(), "note", NOTE_MAX)?;

    let txn = state.db.begin().await?;
    let c = comment_for_update(&txn, req.id).await?;
    if c.hidden_at.is_none() {
        return Err(not_hidden("comment").into());
    }
    let idea_id = c.idea_id;
    let mut row: comment::ActiveModel = c.into();
    row.hidden_at = Set(None);
    row.hidden_by = Set(None);
    row.hidden_reason = Set(None);
    row.hidden_note = Set(None);
    row.update(&txn).await?;
    events::record_moderation(
        &txn,
        idea_id,
        events::COMMENT_RESTORED,
        uuid,
        Some(req.id),
        note,
        None,
    )
    .await?;
    txn.commit().await?;
    Ok(Json(Done { success: true }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_reasons_match_the_schema() {
        // The hidden_reason CHECKs in src/sqitch/core/deploy/001_schema.sql,
        // on idea and on comment.
        let schema = include_str!("../../../sqitch/core/deploy/001_schema.sql");
        for (code, label) in REASONS {
            assert_eq!(
                schema.matches(&format!("'{code}'")).count(),
                2,
                "{code} in both CHECKs"
            );
            assert_eq!(reason_label(code), *label);
        }
        assert_eq!(reason_label("unheard_of"), "unheard_of");
    }

    #[test]
    fn a_hide_needs_a_known_reason_and_a_note_for_other() {
        assert_eq!(
            check_hide("spam", Some("  ")).unwrap(),
            Hide {
                reason: "spam".into(),
                note: None
            }
        );
        let err = check_hide("rude", None).unwrap_err();
        assert!(err.message().contains("reason must be one of"), "{err}");
        let err = check_hide(OTHER, Some(" ")).unwrap_err();
        assert!(err.message().contains("note is required"), "{err}");
        assert_eq!(
            check_hide(OTHER, Some(" Personal details ")).unwrap().note,
            Some("Personal details".into())
        );
        assert!(check_hide("spam", Some(&"x".repeat(NOTE_MAX + 1))).is_err());
    }

    #[test]
    fn moderation_shows_only_on_hidden_rows() {
        let at = Utc::now().fixed_offset();
        let by = Uuid::from_u128(9);
        let names = HashMap::from([(by, "Mod".to_string())]);
        assert_eq!(of(None, None, None, None, &names), None);
        let m = of(Some(at), Some(by), Some("spam"), Some("n"), &names).unwrap();
        assert_eq!(
            (
                m.reason.as_str(),
                m.note.as_deref(),
                m.hidden_by.display_name.as_deref()
            ),
            ("spam", Some("n"), Some("Mod"))
        );
    }
}
