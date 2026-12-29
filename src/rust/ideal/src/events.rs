//! The audit trail (`ideal.idea_event`): one row per change to an idea.

use sea_orm::{ActiveValue::Set, ConnectionTrait, EntityTrait};
use uuid::Uuid;

use crate::entity::idea_event;

pub const SUBMITTED: &str = "submitted";
pub const EDITED: &str = "edited";
pub const WITHDRAWN: &str = "withdrawn";
pub const ROUTED: &str = "routed";
pub const UNROUTED: &str = "unrouted";
pub const PRIMARY_CHANGED: &str = "primary_changed";
pub const MANAGER_ASSIGNED: &str = "manager_assigned";
pub const RETURNED_TO_INTAKE: &str = "returned_to_intake";
pub const STAGE_CHANGED: &str = "stage_changed";
pub const PANEL_DECIDED: &str = "panel_decided";
pub const PATHWAY_SET: &str = "pathway_set";
pub const TRACKING_UPDATED: &str = "tracking_updated";
pub const FEASIBILITY_SAVED: &str = "feasibility_saved";
pub const SCOPING_SAVED: &str = "scoping_saved";
pub const NOTE_ADDED: &str = "note_added";
pub const NOTE_REMOVED: &str = "note_removed";
pub const ATTACHMENT_ADDED: &str = "attachment_added";
pub const ATTACHMENT_REMOVED: &str = "attachment_removed";
pub const IDEA_HIDDEN: &str = "idea_hidden";
pub const IDEA_RESTORED: &str = "idea_restored";
pub const COMMENT_HIDDEN: &str = "comment_hidden";
pub const COMMENT_RESTORED: &str = "comment_restored";

async fn insert(
    db: &impl ConnectionTrait,
    row: idea_event::ActiveModel,
) -> Result<(), sea_orm::DbErr> {
    idea_event::Entity::insert(row).exec(db).await?;
    Ok(())
}

/// Record `kind` on `idea_id`, by `actor` (None: the system), with what
/// the kind needs to render.
pub async fn record(
    db: &impl ConnectionTrait,
    idea_id: i32,
    kind: &str,
    actor: Option<Uuid>,
    detail: Option<serde_json::Value>,
) -> Result<(), sea_orm::DbErr> {
    insert(
        db,
        idea_event::ActiveModel {
            idea_id: Set(idea_id),
            kind: Set(kind.to_string()),
            actor_uuid: Set(actor),
            detail: Set(detail),
            ..Default::default()
        },
    )
    .await
}

/// Record a stage change, with its internal note.
pub async fn record_change(
    db: &impl ConnectionTrait,
    idea_id: i32,
    kind: &str,
    actor: Option<Uuid>,
    from: Option<&str>,
    to: Option<&str>,
    note: Option<String>,
) -> Result<(), sea_orm::DbErr> {
    insert(
        db,
        idea_event::ActiveModel {
            idea_id: Set(idea_id),
            kind: Set(kind.to_string()),
            actor_uuid: Set(actor),
            from_stage: Set(from.map(String::from)),
            to_stage: Set(to.map(String::from)),
            note: Set(note),
            ..Default::default()
        },
    )
    .await
}

/// Record a change to a department's part in the review.
pub async fn record_department(
    db: &impl ConnectionTrait,
    idea_id: i32,
    kind: &str,
    actor: Uuid,
    department_id: i32,
) -> Result<(), sea_orm::DbErr> {
    insert(
        db,
        idea_event::ActiveModel {
            idea_id: Set(idea_id),
            kind: Set(kind.to_string()),
            actor_uuid: Set(Some(actor)),
            department_id: Set(Some(department_id)),
            ..Default::default()
        },
    )
    .await
}

/// Record a moderation action on the idea, or on one of its comments,
/// with the moderator's internal note and what the kind needs to render.
pub async fn record_moderation(
    db: &impl ConnectionTrait,
    idea_id: i32,
    kind: &str,
    actor: Uuid,
    comment_id: Option<i32>,
    note: Option<String>,
    detail: Option<serde_json::Value>,
) -> Result<(), sea_orm::DbErr> {
    insert(
        db,
        idea_event::ActiveModel {
            idea_id: Set(idea_id),
            kind: Set(kind.to_string()),
            actor_uuid: Set(Some(actor)),
            comment_id: Set(comment_id),
            note: Set(note),
            detail: Set(detail),
            ..Default::default()
        },
    )
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_kinds_match_the_schema() {
        // The CHECK in src/sqitch/core/deploy/001_schema.sql.
        let schema = include_str!("../../../sqitch/core/deploy/001_schema.sql");
        for kind in [
            SUBMITTED,
            EDITED,
            WITHDRAWN,
            ROUTED,
            UNROUTED,
            PRIMARY_CHANGED,
            MANAGER_ASSIGNED,
            RETURNED_TO_INTAKE,
            STAGE_CHANGED,
            PANEL_DECIDED,
            PATHWAY_SET,
            TRACKING_UPDATED,
            FEASIBILITY_SAVED,
            SCOPING_SAVED,
            NOTE_ADDED,
            NOTE_REMOVED,
            ATTACHMENT_ADDED,
            ATTACHMENT_REMOVED,
            IDEA_HIDDEN,
            IDEA_RESTORED,
            COMMENT_HIDDEN,
            COMMENT_RESTORED,
        ] {
            assert!(schema.contains(&format!("'{kind}'")), "{kind}");
        }
    }
}
