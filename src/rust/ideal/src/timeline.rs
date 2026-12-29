//! An idea's public timeline: what everyone who can read it sees of its
//! progress. Submission, every stage change, the panel's outcomes and
//! rationale, the chosen pathway, and the public notes. Not the internal
//! notes, the panel's scores, or the reviewers' discussion.

use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, Utc};
use odo_client::error::ApiResult;
use sea_orm::{ColumnTrait, EntityTrait, QueryFilter, QueryOrder};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::entity::{idea_event, panel_decision, status_note};
use crate::lookup::{self, UserRef};
use crate::time::utc;
use crate::{AppState, caller, events, ideas, perms};

#[derive(Serialize, ToSchema, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EntryKind {
    Submitted,
    /// Moved to `stage`.
    Stage,
    /// The panel decided: `outcome`, `rationale`.
    PanelDecision,
    /// The implementation pathway was set: `implementation_path`.
    Pathway,
    /// A public note: `body`, by `author`, at `stage`.
    Note,
}

#[derive(Serialize, ToSchema, Debug)]
pub struct TimelineEntry {
    pub kind: EntryKind,
    pub at: DateTime<Utc>,
    pub stage: Option<String>,
    pub outcome: Option<String>,
    pub rationale: Option<String>,
    pub implementation_path: Option<String>,
    pub body: Option<String>,
    pub author: Option<UserRef>,
}

impl TimelineEntry {
    fn new(kind: EntryKind, at: DateTime<Utc>) -> Self {
        Self {
            kind,
            at,
            stage: None,
            outcome: None,
            rationale: None,
            implementation_path: None,
            body: None,
            author: None,
        }
    }
}

#[derive(Serialize, ToSchema)]
pub struct Timeline {
    /// Oldest first.
    pub rows: Vec<TimelineEntry>,
}

#[derive(Deserialize, ToSchema)]
pub struct TimelineRequest {
    pub id: i32,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/idea/timeline",
    request_body = TimelineRequest,
    responses((status = 200, body = Timeline, description = "The idea's public timeline")),
    security(("bearer" = [])),
    tag = "ideas"
)]
pub async fn timeline(
    State(state): State<Arc<AppState>>,
    Json(req): Json<TimelineRequest>,
) -> ApiResult<Json<Timeline>> {
    caller::authorize(&state, perms::ACCESS).await?;
    ideas::visible(&state, req.id).await?;

    let mut rows = Vec::new();
    for e in idea_event::Entity::find()
        .filter(idea_event::Column::IdeaId.eq(req.id))
        .filter(idea_event::Column::Kind.is_in([
            events::SUBMITTED,
            events::STAGE_CHANGED,
            events::RETURNED_TO_INTAKE,
            events::PATHWAY_SET,
        ]))
        .all(&state.db)
        .await?
    {
        let at = utc(e.created_at);
        rows.push(match e.kind.as_str() {
            events::SUBMITTED => TimelineEntry::new(EntryKind::Submitted, at),
            events::PATHWAY_SET => TimelineEntry {
                implementation_path: e
                    .detail
                    .as_ref()
                    .and_then(|d| d["implementation_path"].as_str())
                    .map(String::from),
                ..TimelineEntry::new(EntryKind::Pathway, at)
            },
            _ => TimelineEntry {
                stage: e.to_stage,
                ..TimelineEntry::new(EntryKind::Stage, at)
            },
        });
    }
    for d in panel_decision::Entity::find()
        .filter(panel_decision::Column::IdeaId.eq(req.id))
        .all(&state.db)
        .await?
    {
        rows.push(TimelineEntry {
            outcome: Some(d.outcome),
            rationale: Some(d.rationale),
            ..TimelineEntry::new(EntryKind::PanelDecision, utc(d.decided_at))
        });
    }
    let notes = status_note::Entity::find()
        .filter(status_note::Column::IdeaId.eq(req.id))
        .filter(status_note::Column::DeletedAt.is_null())
        .order_by_asc(status_note::Column::CreatedAt)
        .all(&state.db)
        .await?;
    let names = lookup::names(&state, notes.iter().map(|n| n.author_uuid)).await;
    for n in notes {
        rows.push(TimelineEntry {
            stage: Some(n.stage),
            body: Some(n.body),
            author: Some(lookup::user_ref(&names, n.author_uuid)),
            ..TimelineEntry::new(EntryKind::Note, utc(n.created_at))
        });
    }
    // In time order; at the same instant, a decision before the stage
    // change it causes, and a note after it.
    let rank = |k: EntryKind| match k {
        EntryKind::Submitted => 0,
        EntryKind::PanelDecision => 1,
        EntryKind::Stage => 2,
        EntryKind::Pathway => 3,
        EntryKind::Note => 4,
    };
    rows.sort_by(|a, b| a.at.cmp(&b.at).then(rank(a.kind).cmp(&rank(b.kind))));
    Ok(Json(Timeline { rows }))
}
