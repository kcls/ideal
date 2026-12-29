//! The review's documents: the Feasibility & Cost Summary, the Scoping &
//! Planning document, and public notes on the idea's timeline.
//!
//! Anyone in the idea's review workspace (its departments' members and
//! directors) writes them. The summary is written in feasibility review,
//! and revised with revisions requested or in panel review; the scoping
//! plan in scoping and implementation. Each takes the `updated_at` the
//! caller read (null when there was none yet).

use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, Utc};
use odo_client::error::{ApiResult, LocalError, LocalResult};
use sea_orm::{ActiveModelTrait, ActiveValue::Set, EntityTrait, QuerySelect, TransactionTrait};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::caller::{self, Caller};
use crate::entity::{feasibility_summary, scoping_plan, status_note};
use crate::ideas::Done;
use crate::lookup::{self, UserRef};
use crate::stage::*;
use crate::time::utc;
use crate::{AppState, departments, events, form, ideas, perms, workflow};

pub const FIELD_MAX: usize = 4000;

pub const FEASIBILITY_STAGES: &[&str] = &[FEASIBILITY_REVIEW, REVISIONS_REQUESTED, PANEL_REVIEW];
pub const SCOPING_STAGES: &[&str] = &[SCOPING, IMPLEMENTATION];

/// A visible idea the caller works on, in one of `stages`.
async fn workspace_idea(
    state: &AppState,
    caller: Uuid,
    id: i32,
    stages: &[&str],
    what: &str,
) -> LocalResult<()> {
    let i = ideas::visible(state, id).await?;
    departments::require_workspace(state, caller, id).await?;
    if !stages.contains(&i.stage.as_str()) {
        return Err(LocalError::conflict(
            "TRANSITION_NOT_ALLOWED",
            None,
            format!(
                "The {what} is written while the idea is in {}.",
                stages.join(" or ")
            ),
        ));
    }
    Ok(())
}

/// Refuse a save against a document changed since the caller read it.
fn require_unchanged(
    current: Option<DateTime<Utc>>,
    read: Option<DateTime<Utc>>,
    code: &'static str,
) -> LocalResult<()> {
    if current == read {
        Ok(())
    } else {
        Err(LocalError::conflict(
            code,
            None,
            "Someone else saved this since you opened it. Reload it and try again.",
        ))
    }
}

#[derive(Deserialize, ToSchema)]
pub struct SaveFeasibilityRequest {
    pub id: i32,
    /// The summary's `updated_at` as read; null if there was none.
    #[serde(default)]
    pub updated_at: Option<DateTime<Utc>>,
    pub feasibility: String,
    pub cost: String,
    pub security: String,
    pub resources: String,
    #[serde(default)]
    pub recommendation: Option<String>,
}

#[derive(Serialize, ToSchema)]
pub struct FeasibilitySummary {
    pub feasibility: String,
    pub cost: String,
    pub security: String,
    pub resources: String,
    pub recommendation: Option<String>,
    pub created_by: UserRef,
    pub updated_by: UserRef,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

pub async fn feasibility_view(
    state: &AppState,
    f: feasibility_summary::Model,
) -> FeasibilitySummary {
    let names = lookup::names(state, [f.created_by, f.updated_by]).await;
    FeasibilitySummary {
        created_by: lookup::user_ref(&names, f.created_by),
        updated_by: lookup::user_ref(&names, f.updated_by),
        created_at: utc(f.created_at),
        updated_at: utc(f.updated_at),
        feasibility: f.feasibility,
        cost: f.cost,
        security: f.security,
        resources: f.resources,
        recommendation: f.recommendation,
    }
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/feasibility/save",
    request_body = SaveFeasibilityRequest,
    responses(
        (status = 200, body = FeasibilitySummary, description = "The summary, as saved"),
        (status = 409, description = "FEASIBILITY_CHANGED, or the idea isn't at a stage that takes one"),
    ),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn save_feasibility(
    State(state): State<Arc<AppState>>,
    Json(req): Json<SaveFeasibilityRequest>,
) -> ApiResult<Json<FeasibilitySummary>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_ACCESS).await?;
    let feasibility = form::required(&req.feasibility, "feasibility", 1, FIELD_MAX)?;
    let cost = form::required(&req.cost, "cost", 1, FIELD_MAX)?;
    let security = form::required(&req.security, "security", 1, FIELD_MAX)?;
    let resources = form::required(&req.resources, "resources", 1, FIELD_MAX)?;
    let recommendation =
        form::optional(req.recommendation.as_deref(), "recommendation", FIELD_MAX)?;
    workspace_idea(
        &state,
        uuid,
        req.id,
        FEASIBILITY_STAGES,
        "feasibility summary",
    )
    .await?;

    let txn = state.db.begin().await?;
    let existing = feasibility_summary::Entity::find_by_id(req.id)
        .lock_exclusive()
        .one(&txn)
        .await?;
    require_unchanged(
        existing.as_ref().map(|f| utc(f.updated_at)),
        req.updated_at,
        "FEASIBILITY_CHANGED",
    )?;
    let saved = match existing {
        Some(f) => {
            let mut row: feasibility_summary::ActiveModel = f.into();
            row.feasibility = Set(feasibility);
            row.cost = Set(cost);
            row.security = Set(security);
            row.resources = Set(resources);
            row.recommendation = Set(recommendation);
            row.updated_by = Set(uuid);
            row.update(&txn).await?
        }
        None => {
            feasibility_summary::ActiveModel {
                idea_id: Set(req.id),
                feasibility: Set(feasibility),
                cost: Set(cost),
                security: Set(security),
                resources: Set(resources),
                recommendation: Set(recommendation),
                created_by: Set(uuid),
                updated_by: Set(uuid),
                ..Default::default()
            }
            .insert(&txn)
            .await?
        }
    };
    events::record(&txn, req.id, events::FEASIBILITY_SAVED, Some(uuid), None).await?;
    txn.commit().await?;
    Ok(Json(feasibility_view(&state, saved).await))
}

#[derive(Deserialize, ToSchema)]
pub struct SaveScopingRequest {
    pub id: i32,
    /// The plan's `updated_at` as read; null if there was none.
    #[serde(default)]
    pub updated_at: Option<DateTime<Utc>>,
    #[serde(default)]
    pub pilot_design: Option<String>,
    #[serde(default)]
    pub testing_scope: Option<String>,
    #[serde(default)]
    pub success_metrics: Option<String>,
    #[serde(default)]
    pub resource_needs: Option<String>,
    #[serde(default)]
    pub dependencies_risks: Option<String>,
    #[serde(default)]
    pub change_management: Option<String>,
    #[serde(default)]
    pub equity_accessibility: Option<String>,
    #[serde(default)]
    pub budget_path: Option<String>,
}

#[derive(Serialize, ToSchema)]
pub struct ScopingPlan {
    pub pilot_design: Option<String>,
    pub testing_scope: Option<String>,
    pub success_metrics: Option<String>,
    pub resource_needs: Option<String>,
    pub dependencies_risks: Option<String>,
    pub change_management: Option<String>,
    pub equity_accessibility: Option<String>,
    pub budget_path: Option<String>,
    pub created_by: UserRef,
    pub updated_by: UserRef,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

pub async fn scoping_view(state: &AppState, p: scoping_plan::Model) -> ScopingPlan {
    let names = lookup::names(state, [p.created_by, p.updated_by]).await;
    ScopingPlan {
        created_by: lookup::user_ref(&names, p.created_by),
        updated_by: lookup::user_ref(&names, p.updated_by),
        created_at: utc(p.created_at),
        updated_at: utc(p.updated_at),
        pilot_design: p.pilot_design,
        testing_scope: p.testing_scope,
        success_metrics: p.success_metrics,
        resource_needs: p.resource_needs,
        dependencies_risks: p.dependencies_risks,
        change_management: p.change_management,
        equity_accessibility: p.equity_accessibility,
        budget_path: p.budget_path,
    }
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/scoping/save",
    request_body = SaveScopingRequest,
    responses(
        (status = 200, body = ScopingPlan, description = "The plan, as saved"),
        (status = 409, description = "SCOPING_CHANGED, or the idea isn't in scoping or implementation"),
    ),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn save_scoping(
    State(state): State<Arc<AppState>>,
    Json(req): Json<SaveScopingRequest>,
) -> ApiResult<Json<ScopingPlan>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_ACCESS).await?;
    let f = |v: &Option<String>, name: &str| form::optional(v.as_deref(), name, FIELD_MAX);
    let fields = (
        f(&req.pilot_design, "pilot_design")?,
        f(&req.testing_scope, "testing_scope")?,
        f(&req.success_metrics, "success_metrics")?,
        f(&req.resource_needs, "resource_needs")?,
        f(&req.dependencies_risks, "dependencies_risks")?,
        f(&req.change_management, "change_management")?,
        f(&req.equity_accessibility, "equity_accessibility")?,
        f(&req.budget_path, "budget_path")?,
    );
    workspace_idea(&state, uuid, req.id, SCOPING_STAGES, "scoping plan").await?;

    let txn = state.db.begin().await?;
    let existing = scoping_plan::Entity::find_by_id(req.id)
        .lock_exclusive()
        .one(&txn)
        .await?;
    require_unchanged(
        existing.as_ref().map(|p| utc(p.updated_at)),
        req.updated_at,
        "SCOPING_CHANGED",
    )?;
    let is_new = existing.is_none();
    let mut row: scoping_plan::ActiveModel = match existing {
        Some(p) => p.into(),
        None => scoping_plan::ActiveModel {
            idea_id: Set(req.id),
            created_by: Set(uuid),
            ..Default::default()
        },
    };
    row.pilot_design = Set(fields.0);
    row.testing_scope = Set(fields.1);
    row.success_metrics = Set(fields.2);
    row.resource_needs = Set(fields.3);
    row.dependencies_risks = Set(fields.4);
    row.change_management = Set(fields.5);
    row.equity_accessibility = Set(fields.6);
    row.budget_path = Set(fields.7);
    row.updated_by = Set(uuid);
    let saved = if is_new {
        row.insert(&txn).await?
    } else {
        row.update(&txn).await?
    };
    events::record(&txn, req.id, events::SCOPING_SAVED, Some(uuid), None).await?;
    txn.commit().await?;
    Ok(Json(scoping_view(&state, saved).await))
}

#[derive(Serialize, ToSchema)]
pub struct StatusNote {
    pub id: i32,
    /// The stage the idea was in when it was written.
    pub stage: String,
    pub body: String,
    pub author: UserRef,
    pub created_at: DateTime<Utc>,
}

pub fn note_view(
    n: status_note::Model,
    names: &std::collections::HashMap<Uuid, String>,
) -> StatusNote {
    StatusNote {
        author: lookup::user_ref(names, n.author_uuid),
        id: n.id,
        stage: n.stage,
        body: n.body,
        created_at: utc(n.created_at),
    }
}

#[derive(Deserialize, ToSchema)]
pub struct AddNoteRequest {
    pub id: i32,
    /// Public: everyone who can read the idea sees it on its timeline.
    pub body: String,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/note/add",
    request_body = AddNoteRequest,
    responses((status = 200, body = StatusNote, description = "The note, on the idea's public timeline")),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn add_note(
    State(state): State<Arc<AppState>>,
    Json(req): Json<AddNoteRequest>,
) -> ApiResult<Json<StatusNote>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_ACCESS).await?;
    let body = form::required(&req.body, "body", 1, workflow::NOTE_MAX)?;
    let i = ideas::visible(&state, req.id).await?;
    departments::require_workspace(&state, uuid, req.id).await?;

    let txn = state.db.begin().await?;
    let note = workflow::add_status_note(&txn, i.id, &i.stage, &body, uuid).await?;
    txn.commit().await?;
    let names = lookup::names(&state, [uuid]).await;
    Ok(Json(note_view(note, &names)))
}

#[derive(Deserialize, ToSchema)]
pub struct NoteId {
    pub note_id: i32,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/note/remove",
    request_body = NoteId,
    responses((status = 200, body = Done, description = "Removed from the timeline")),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn remove_note(
    State(state): State<Arc<AppState>>,
    Json(req): Json<NoteId>,
) -> ApiResult<Json<Done>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_ACCESS).await?;
    let note = status_note::Entity::find_by_id(req.note_id)
        .one(&state.db)
        .await?
        .filter(|n| n.deleted_at.is_none())
        .ok_or_else(|| LocalError::not_found("note"))?;
    ideas::visible(&state, note.idea_id).await?;
    let role = departments::require_workspace(&state, uuid, note.idea_id).await?;
    if note.author_uuid != uuid && !role.director {
        return Err(LocalError::permission_denied("remove another reviewer's note", None).into());
    }

    let txn = state.db.begin().await?;
    let idea_id = note.idea_id;
    let mut row: status_note::ActiveModel = note.into();
    row.deleted_at = Set(Some(Utc::now().into()));
    row.deleted_by = Set(Some(uuid));
    row.update(&txn).await?;
    events::record(
        &txn,
        idea_id,
        events::NOTE_REMOVED,
        Some(uuid),
        Some(serde_json::json!({ "note_id": req.note_id })),
    )
    .await?;
    txn.commit().await?;
    Ok(Json(Done { success: true }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    #[test]
    fn a_save_must_follow_what_was_read() {
        let t = Utc.with_ymd_and_hms(2026, 11, 25, 12, 0, 0).unwrap();
        assert!(require_unchanged(None, None, "X").is_ok(), "first save");
        assert!(require_unchanged(Some(t), Some(t), "X").is_ok());
        assert_eq!(
            require_unchanged(Some(t), None, "X").unwrap_err().code(),
            "X",
            "someone saved first"
        );
        assert!(require_unchanged(None, Some(t), "X").is_err());
    }

    #[test]
    fn documents_have_their_stages() {
        assert!(FEASIBILITY_STAGES.contains(&FEASIBILITY_REVIEW));
        assert!(!FEASIBILITY_STAGES.contains(&SCOPING));
        assert!(SCOPING_STAGES.contains(&IMPLEMENTATION));
        assert!(!SCOPING_STAGES.contains(&LAUNCHED));
    }
}
