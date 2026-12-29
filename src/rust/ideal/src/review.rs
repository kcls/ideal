//! The review workspace: the queue, one idea's review view, its history,
//! and the reviewers' private discussion.
//!
//! The queue's "mine" is the ideas routed to the caller's departments, or
//! for which they are the responsible manager; "intake" (Submitted) and
//! "all" are directors'. Feasibility reviews are flagged overdue or due
//! soon against today in the organisation's time zone.

use std::collections::HashMap;
use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, NaiveDate, Utc};
use odo_client::error::{ApiResult, LocalError};
use odo_service::admin::{Page, Paginated};
use sea_orm::sea_query::{Expr, NullOrdering};
use sea_orm::{
    ActiveModelTrait, ActiveValue::Set, ColumnTrait, Condition, EntityTrait, Order, PaginatorTrait,
    QueryFilter, QueryOrder, QuerySelect,
};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;

use crate::caller::{self, Caller};
use crate::clock::{self, DueStatus};
use crate::departments::{self, ReviewRole, RoutedDepartment};
use crate::documents::{self, FeasibilitySummary, ScopingPlan, StatusNote};
use crate::entity::{
    department, feasibility_summary, idea, idea_event, panel_decision, review_message,
    scoping_plan, status_note,
};
use crate::ideas::{self, IdeaDetail, IdeaSummary};
use crate::lookup::{self, UserRef};
use crate::time::utc;
use crate::workflow::{self, Move, Scores};
use crate::{AppState, form, perms, settings, stage};

pub const MESSAGE_MAX: usize = 4000;

odo_service::page_type!(ReviewQueuePage, QueueRow, "One page of the review queue.");

#[derive(Deserialize, ToSchema, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum QueueScope {
    /// Routed to the caller's departments, or theirs as responsible manager.
    #[default]
    Mine,
    /// Submitted ideas awaiting intake (directors).
    Intake,
    /// Every idea (directors).
    All,
}

#[derive(Deserialize, ToSchema, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum QueueSort {
    /// Soonest feasibility due date first, then longest waiting.
    #[default]
    Due,
    /// Longest in its stage first.
    Waiting,
    /// Newest first.
    Newest,
}

#[derive(Deserialize, ToSchema, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DueFilter {
    Overdue,
    DueSoon,
}

#[derive(Deserialize, ToSchema, Default)]
pub struct ReviewQueueRequest {
    #[serde(default)]
    pub scope: QueueScope,
    /// Any of these stages. Default: the open stages (intake: Submitted).
    #[serde(default)]
    pub stages: Vec<String>,
    #[serde(default)]
    pub department_id: Option<i32>,
    /// Feasibility reviews overdue, or due soon.
    #[serde(default)]
    pub due: Option<DueFilter>,
    #[serde(default)]
    pub sort_by: Option<QueueSort>,
    #[serde(flatten)]
    pub page: Page,
}

#[derive(Serialize, ToSchema, Debug)]
pub struct QueueRow {
    #[serde(flatten)]
    pub idea: IdeaSummary,
    pub priority: String,
    pub responsible_manager: Option<UserRef>,
    pub feasibility_due_on: Option<NaiveDate>,
    /// Only for an idea in feasibility review.
    pub due_status: Option<DueStatus>,
    pub stage_entered_at: DateTime<Utc>,
}

/// A feasibility review's status: none outside feasibility review.
fn review_due(i: &idea::Model, today: NaiveDate, soon_days: i32) -> Option<DueStatus> {
    (i.stage == stage::FEASIBILITY_REVIEW)
        .then_some(i.feasibility_due_on)
        .flatten()
        .and_then(|due| clock::due_status(due, today, soon_days))
}

fn open_stages() -> Vec<String> {
    stage::ALL
        .iter()
        .filter(|s| workflow::is_open(s))
        .map(|s| s.to_string())
        .collect()
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/queue",
    request_body = ReviewQueueRequest,
    responses((status = 200, body = ReviewQueuePage, description = "One page of the review queue")),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn queue(
    State(state): State<Arc<AppState>>,
    req: Option<Json<ReviewQueueRequest>>,
) -> ApiResult<Json<ReviewQueuePage>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_ACCESS).await?;
    let req = req.map(|Json(r)| r).unwrap_or_default();
    if req.scope != QueueScope::Mine && !caller::has_perm(&state, perms::REVIEW_MANAGE).await? {
        return Err(LocalError::permission_denied(perms::REVIEW_MANAGE, None).into());
    }
    if let Some(bad) = req.stages.iter().find(|s| !stage::is_stage(s)) {
        return Err(LocalError::invalid_input(format!("stages: unknown stage {bad}")).into());
    }

    let s = settings::load(&state.db).await?;
    let today = clock::today(&state).await?;

    let mut cond = Condition::all()
        .add(idea::Column::DeletedAt.is_null())
        .add(idea::Column::HiddenAt.is_null());
    let stages = match req.scope {
        QueueScope::Intake => vec![stage::SUBMITTED.to_string()],
        _ if !req.stages.is_empty() => req.stages.clone(),
        _ => open_stages(),
    };
    cond = cond.add(idea::Column::Stage.is_in(stages));
    if req.scope == QueueScope::Mine {
        let mine = departments::of_member(&state.db, uuid).await?;
        cond = cond.add(
            Condition::any()
                .add(Expr::cust_with_values(
                    r#"EXISTS (SELECT 1 FROM ideal.idea_routing r WHERE r.idea_id = "idea"."id" AND r.department_id = ANY($1))"#,
                    [mine],
                ))
                .add(idea::Column::ResponsibleManagerUuid.eq(uuid)),
        );
    }
    if let Some(d) = req.department_id {
        cond = cond.add(Expr::cust_with_values(
            r#"EXISTS (SELECT 1 FROM ideal.idea_routing r WHERE r.idea_id = "idea"."id" AND r.department_id = $1)"#,
            [d],
        ));
    }
    if let Some(due) = req.due {
        cond = cond.add(idea::Column::Stage.eq(stage::FEASIBILITY_REVIEW));
        cond = match due {
            DueFilter::Overdue => cond.add(idea::Column::FeasibilityDueOn.lt(today)),
            DueFilter::DueSoon => cond.add(idea::Column::FeasibilityDueOn.gte(today)).add(
                idea::Column::FeasibilityDueOn
                    .lte(clock::add_days(today, s.feasibility_due_soon_days)),
            ),
        };
    }

    let query = idea::Entity::find().filter(cond);
    let total = query.clone().count(&state.db).await? as i64;
    let query = match req.sort_by.unwrap_or_default() {
        QueueSort::Due => query
            .order_by_with_nulls(
                idea::Column::FeasibilityDueOn,
                Order::Asc,
                NullOrdering::Last,
            )
            .order_by_asc(idea::Column::StageEnteredAt),
        QueueSort::Waiting => query.order_by_asc(idea::Column::StageEnteredAt),
        QueueSort::Newest => query.order_by_desc(idea::Column::CreatedAt),
    };
    let rows = query
        .order_by_desc(idea::Column::Id)
        .limit(req.page.limit())
        .offset(req.page.offset())
        .all(&state.db)
        .await?;

    let managers = lookup::names(
        &state,
        rows.iter().filter_map(|i| i.responsible_manager_uuid),
    )
    .await;
    let extras: Vec<_> = rows
        .iter()
        .map(|i| {
            (
                i.priority.clone(),
                i.responsible_manager_uuid
                    .map(|m| lookup::user_ref(&managers, m)),
                i.feasibility_due_on,
                review_due(i, today, s.feasibility_due_soon_days),
                utc(i.stage_entered_at),
            )
        })
        .collect();
    let summaries = ideas::summaries(&state, uuid, rows).await?;
    let rows = summaries
        .into_iter()
        .zip(extras)
        .map(
            |(
                idea,
                (priority, responsible_manager, feasibility_due_on, due_status, stage_entered_at),
            )| QueueRow {
                idea,
                priority,
                responsible_manager,
                feasibility_due_on,
                due_status,
                stage_entered_at,
            },
        )
        .collect();
    Ok(Json(Paginated::new(rows, total).into()))
}

#[derive(Serialize, ToSchema)]
pub struct RoutingRow {
    pub department: RoutedDepartment,
    pub routed_by: UserRef,
    pub routed_at: DateTime<Utc>,
}

#[derive(Serialize, ToSchema)]
pub struct PanelDecisionRow {
    pub id: i32,
    pub outcome: String,
    pub rationale: String,
    pub scores: Scores,
    pub meeting_on: Option<NaiveDate>,
    pub decided_by: UserRef,
    pub decided_at: DateTime<Utc>,
}

#[derive(Serialize, ToSchema)]
pub struct RoleView {
    pub director: bool,
    pub routed_member: bool,
}

/// One idea, as its reviewers see it.
#[derive(Serialize, ToSchema)]
pub struct ReviewDetail {
    pub idea: IdeaDetail,
    pub priority: String,
    pub feasibility_due_on: Option<NaiveDate>,
    pub due_status: Option<DueStatus>,
    pub routings: Vec<RoutingRow>,
    pub feasibility: Option<FeasibilitySummary>,
    pub scoping: Option<ScopingPlan>,
    /// Oldest first.
    pub decisions: Vec<PanelDecisionRow>,
    /// The public notes, oldest first.
    pub notes: Vec<StatusNote>,
    /// The stage changes the caller may make (`review/transition`).
    pub moves: Vec<Move>,
    pub role: RoleView,
}

#[derive(Deserialize, ToSchema)]
pub struct ReviewId {
    pub id: i32,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/get",
    request_body = ReviewId,
    responses((status = 200, body = ReviewDetail, description = "The idea's review")),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn get_review(
    State(state): State<Arc<AppState>>,
    Json(req): Json<ReviewId>,
) -> ApiResult<Json<ReviewDetail>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_ACCESS).await?;
    let i = ideas::visible(&state, req.id).await?;
    let role: ReviewRole = departments::require_workspace(&state, uuid, req.id).await?;
    let s = settings::load(&state.db).await?;
    let today = clock::today(&state).await?;

    let routings = departments::routings(&state.db, i.id).await?;
    let department_names: HashMap<i32, String> = department::Entity::find()
        .filter(
            department::Column::Id
                .is_in(routings.iter().map(|r| r.department_id).collect::<Vec<_>>()),
        )
        .all(&state.db)
        .await?
        .into_iter()
        .map(|d| (d.id, d.name))
        .collect();
    let decisions = panel_decision::Entity::find()
        .filter(panel_decision::Column::IdeaId.eq(i.id))
        .order_by_asc(panel_decision::Column::DecidedAt)
        .all(&state.db)
        .await?;
    let notes = status_note::Entity::find()
        .filter(status_note::Column::IdeaId.eq(i.id))
        .filter(status_note::Column::DeletedAt.is_null())
        .order_by_asc(status_note::Column::CreatedAt)
        .all(&state.db)
        .await?;
    let names = lookup::names(
        &state,
        routings
            .iter()
            .map(|r| r.routed_by)
            .chain(decisions.iter().map(|d| d.decided_by))
            .chain(notes.iter().map(|n| n.author_uuid)),
    )
    .await;
    let feasibility = match feasibility_summary::Entity::find_by_id(i.id)
        .one(&state.db)
        .await?
    {
        Some(f) => Some(documents::feasibility_view(&state, f).await),
        None => None,
    };
    let scoping = match scoping_plan::Entity::find_by_id(i.id)
        .one(&state.db)
        .await?
    {
        Some(p) => Some(documents::scoping_view(&state, p).await),
        None => None,
    };

    let detail = ReviewDetail {
        priority: i.priority.clone(),
        feasibility_due_on: i.feasibility_due_on,
        due_status: review_due(&i, today, s.feasibility_due_soon_days),
        routings: routings
            .into_iter()
            .map(|r| RoutingRow {
                department: RoutedDepartment {
                    id: r.department_id,
                    name: department_names
                        .get(&r.department_id)
                        .cloned()
                        .unwrap_or_default(),
                    is_primary: r.is_primary,
                },
                routed_by: lookup::user_ref(&names, r.routed_by),
                routed_at: utc(r.created_at),
            })
            .collect(),
        feasibility,
        scoping,
        decisions: decisions
            .into_iter()
            .map(|d| PanelDecisionRow {
                decided_by: lookup::user_ref(&names, d.decided_by),
                id: d.id,
                outcome: d.outcome,
                rationale: d.rationale,
                scores: Scores {
                    impact: d.score_impact,
                    cost: d.score_cost,
                    risk: d.score_risk,
                    equity: d.score_equity,
                    scalability: d.score_scalability,
                    alignment: d.score_alignment,
                },
                meeting_on: d.meeting_on,
                decided_at: utc(d.decided_at),
            })
            .collect(),
        notes: notes
            .into_iter()
            .map(|n| documents::note_view(n, &names))
            .collect(),
        moves: workflow::moves_for(&i.stage, role),
        role: RoleView {
            director: role.director,
            routed_member: role.routed_member,
        },
        idea: ideas::detail(&state, uuid, i).await?,
    };
    Ok(Json(detail))
}

#[derive(Serialize, ToSchema)]
pub struct DepartmentRef {
    pub id: i32,
    pub name: String,
}

#[derive(Serialize, ToSchema)]
pub struct HistoryRow {
    pub id: i64,
    pub kind: String,
    /// Null for the system.
    pub actor: Option<UserRef>,
    pub from_stage: Option<String>,
    pub to_stage: Option<String>,
    pub department: Option<DepartmentRef>,
    /// The internal note (e.g. why it returned to intake).
    pub note: Option<String>,
    /// What the kind needs to render (the fields an edit changed, ...).
    pub detail: Option<serde_json::Value>,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize, ToSchema)]
pub struct History {
    /// Oldest first.
    pub rows: Vec<HistoryRow>,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/history",
    request_body = ReviewId,
    responses((status = 200, body = History, description = "Every change to the idea")),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn history(
    State(state): State<Arc<AppState>>,
    Json(req): Json<ReviewId>,
) -> ApiResult<Json<History>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_ACCESS).await?;
    ideas::visible(&state, req.id).await?;
    departments::require_workspace(&state, uuid, req.id).await?;

    let events = idea_event::Entity::find()
        .filter(idea_event::Column::IdeaId.eq(req.id))
        .order_by_asc(idea_event::Column::CreatedAt)
        .order_by_asc(idea_event::Column::Id)
        .all(&state.db)
        .await?;
    let names = lookup::names(&state, events.iter().filter_map(|e| e.actor_uuid)).await;
    let department_names: HashMap<i32, String> = department::Entity::find()
        .filter(
            department::Column::Id.is_in(
                events
                    .iter()
                    .filter_map(|e| e.department_id)
                    .collect::<Vec<_>>(),
            ),
        )
        .all(&state.db)
        .await?
        .into_iter()
        .map(|d| (d.id, d.name))
        .collect();
    let rows = events
        .into_iter()
        .map(|e| HistoryRow {
            actor: e.actor_uuid.map(|a| lookup::user_ref(&names, a)),
            department: e.department_id.map(|id| DepartmentRef {
                id,
                name: department_names.get(&id).cloned().unwrap_or_default(),
            }),
            id: e.id,
            kind: e.kind,
            from_stage: e.from_stage,
            to_stage: e.to_stage,
            note: e.note,
            detail: e.detail,
            created_at: utc(e.created_at),
        })
        .collect();
    Ok(Json(History { rows }))
}

#[derive(Serialize, ToSchema)]
pub struct MessageRow {
    pub id: i32,
    pub author: UserRef,
    pub body: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Serialize, ToSchema)]
pub struct MessageList {
    /// Oldest first.
    pub rows: Vec<MessageRow>,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/message/list",
    request_body = ReviewId,
    responses((status = 200, body = MessageList, description = "The reviewers' private discussion")),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn list_messages(
    State(state): State<Arc<AppState>>,
    Json(req): Json<ReviewId>,
) -> ApiResult<Json<MessageList>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_ACCESS).await?;
    ideas::visible(&state, req.id).await?;
    departments::require_workspace(&state, uuid, req.id).await?;
    let messages = review_message::Entity::find()
        .filter(review_message::Column::IdeaId.eq(req.id))
        .order_by_asc(review_message::Column::CreatedAt)
        .order_by_asc(review_message::Column::Id)
        .all(&state.db)
        .await?;
    let names = lookup::names(&state, messages.iter().map(|m| m.author_uuid)).await;
    Ok(Json(MessageList {
        rows: messages
            .into_iter()
            .map(|m| MessageRow {
                author: lookup::user_ref(&names, m.author_uuid),
                id: m.id,
                body: m.body,
                created_at: utc(m.created_at),
            })
            .collect(),
    }))
}

#[derive(Deserialize, ToSchema)]
pub struct CreateMessageRequest {
    pub id: i32,
    pub body: String,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/message/create",
    request_body = CreateMessageRequest,
    responses((status = 200, body = MessageRow, description = "The message")),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn create_message(
    State(state): State<Arc<AppState>>,
    Json(req): Json<CreateMessageRequest>,
) -> ApiResult<Json<MessageRow>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_ACCESS).await?;
    let body = form::required(&req.body, "body", 1, MESSAGE_MAX)?;
    ideas::visible(&state, req.id).await?;
    departments::require_workspace(&state, uuid, req.id).await?;
    let m = review_message::ActiveModel {
        idea_id: Set(req.id),
        author_uuid: Set(uuid),
        body: Set(body),
        ..Default::default()
    }
    .insert(&state.db)
    .await?;
    let names = lookup::names(&state, [uuid]).await;
    Ok(Json(MessageRow {
        author: lookup::user_ref(&names, uuid),
        id: m.id,
        body: m.body,
        created_at: utc(m.created_at),
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_open_stages_queue_by_default() {
        let open = open_stages();
        assert!(open.contains(&stage::SUBMITTED.to_string()));
        assert!(open.contains(&stage::IMPLEMENTATION.to_string()));
        assert!(!open.contains(&stage::LAUNCHED.to_string()));
        assert!(!open.contains(&stage::CLOSED_CRITERIA.to_string()));
    }
}
