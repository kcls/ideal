//! Directors' review controls: which departments review an idea (one
//! primary, more for co-review), its responsible manager, and its tracking
//! fields (priority, expected next step, estimates, project link, the
//! pathway once in implementation).

use std::collections::HashSet;
use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, NaiveDate, Utc};
use odo_client::error::{ApiResult, LocalError, LocalResult};
use sea_orm::sea_query::Expr;
use sea_orm::{
    ActiveModelTrait, ActiveValue::Set, ColumnTrait, ConnectionTrait, EntityTrait, QueryFilter,
    TransactionTrait,
};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::caller::{self, Caller};
use crate::entity::{department, department_member, idea, idea_routing};
use crate::stage::IMPLEMENTATION;
use crate::time::utc;
use crate::workflow::{self, PATHWAYS};
use crate::{AppState, departments, events, form, notify, perms, stage};

pub const PRIORITIES: &[&str] = &["high", "medium", "low"];
const EST_MAX: usize = 60;
const URL_MAX: usize = 500;

/// Bump the idea's `updated_at` (the trigger stamps it), for a change that
/// lives in another table but must conflict with a stale read.
async fn touch(db: &impl ConnectionTrait, idea_id: i32) -> LocalResult<()> {
    idea::Entity::update_many()
        .col_expr(idea::Column::UpdatedAt, Expr::current_timestamp())
        .filter(idea::Column::Id.eq(idea_id))
        .exec(db)
        .await?;
    Ok(())
}

#[derive(Serialize, ToSchema)]
pub struct Updated {
    /// The idea's new `updated_at`, for the next write.
    pub updated_at: DateTime<Utc>,
}

async fn updated(db: &impl ConnectionTrait, idea_id: i32) -> LocalResult<Updated> {
    let i = idea::Entity::find_by_id(idea_id)
        .one(db)
        .await?
        .ok_or_else(|| LocalError::not_found("idea"))?;
    Ok(Updated {
        updated_at: utc(i.updated_at),
    })
}

/// What changes between two routings: departments removed, departments
/// added, and whether the primary moved.
#[derive(Debug, PartialEq, Eq)]
struct RouteDiff {
    removed: Vec<i32>,
    added: Vec<i32>,
    primary_changed: bool,
}

fn diff(current: &[idea_routing::Model], wanted: &[i32]) -> RouteDiff {
    let have: Vec<i32> = current.iter().map(|r| r.department_id).collect();
    let old_primary = current
        .iter()
        .find(|r| r.is_primary)
        .map(|r| r.department_id);
    RouteDiff {
        removed: have
            .iter()
            .filter(|d| !wanted.contains(d))
            .copied()
            .collect(),
        added: wanted
            .iter()
            .filter(|d| !have.contains(d))
            .copied()
            .collect(),
        primary_changed: old_primary != wanted.first().copied(),
    }
}

#[derive(Deserialize, ToSchema)]
pub struct RouteRequest {
    pub id: i32,
    pub updated_at: DateTime<Utc>,
    /// The reviewing departments, the primary first. Empty only while the
    /// idea is Submitted.
    pub department_ids: Vec<i32>,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/route",
    request_body = RouteRequest,
    responses((status = 200, body = Updated, description = "Routed; a responsible manager outside the new departments is cleared")),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn route(
    State(state): State<Arc<AppState>>,
    Json(req): Json<RouteRequest>,
) -> ApiResult<Json<Updated>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_MANAGE).await?;
    let mut wanted = Vec::new();
    for d in &req.department_ids {
        if !wanted.contains(d) {
            wanted.push(*d);
        }
    }

    let txn = state.db.begin().await?;
    let (i, _) = workflow::load_for_review(&state, &txn, uuid, req.id, req.updated_at).await?;
    if !workflow::is_open(&i.stage) {
        return Err(LocalError::conflict(
            "IDEA_FINAL",
            None,
            "A launched or closed idea's routing can't change. Reopen it first.",
        )
        .into());
    }
    if wanted.is_empty() && i.stage != stage::SUBMITTED {
        return Err(LocalError::invalid_input(
            "department_ids: an idea under review needs at least one department",
        )
        .into());
    }

    let current = departments::routings(&txn, i.id).await?;
    let d = diff(&current, &wanted);
    if !d.added.is_empty() {
        let found = department::Entity::find()
            .filter(department::Column::Id.is_in(d.added.clone()))
            .all(&txn)
            .await?;
        for id in &d.added {
            match found.iter().find(|x| x.id == *id) {
                None => {
                    return Err(LocalError::invalid_input(format!(
                        "department_ids: {id} is not a known department"
                    ))
                    .into());
                }
                Some(x) if !x.is_active => {
                    return Err(LocalError::invalid_input(format!(
                        "department_ids: {} is archived",
                        x.name
                    ))
                    .into());
                }
                Some(_) => {}
            }
        }
    }

    for dep in &d.removed {
        idea_routing::Entity::delete_by_id((i.id, *dep))
            .exec(&txn)
            .await?;
        events::record_department(&txn, i.id, events::UNROUTED, uuid, *dep).await?;
    }
    // Clear the old primary before setting the new one: one primary per
    // idea is a unique index.
    idea_routing::Entity::update_many()
        .col_expr(idea_routing::Column::IsPrimary, Expr::value(false))
        .filter(idea_routing::Column::IdeaId.eq(i.id))
        .exec(&txn)
        .await?;
    for dep in &d.added {
        idea_routing::Entity::insert(idea_routing::ActiveModel {
            idea_id: Set(i.id),
            department_id: Set(*dep),
            is_primary: Set(false),
            routed_by: Set(uuid),
            ..Default::default()
        })
        .exec(&txn)
        .await?;
        events::record_department(&txn, i.id, events::ROUTED, uuid, *dep).await?;
    }
    if let Some(primary) = wanted.first() {
        idea_routing::Entity::update_many()
            .col_expr(idea_routing::Column::IsPrimary, Expr::value(true))
            .filter(idea_routing::Column::IdeaId.eq(i.id))
            .filter(idea_routing::Column::DepartmentId.eq(*primary))
            .exec(&txn)
            .await?;
        if d.primary_changed && !current.is_empty() {
            events::record_department(&txn, i.id, events::PRIMARY_CHANGED, uuid, *primary).await?;
        }
    }

    // A responsible manager must belong to a reviewing department.
    if let Some(manager) = i.responsible_manager_uuid {
        let theirs: HashSet<i32> = departments::of_member(&txn, manager)
            .await?
            .into_iter()
            .collect();
        if !wanted.iter().any(|d| theirs.contains(d)) {
            let mut row: idea::ActiveModel = i.clone().into();
            row.responsible_manager_uuid = Set(None);
            row.update(&txn).await?;
            events::record(
                &txn,
                i.id,
                events::MANAGER_ASSIGNED,
                Some(uuid),
                Some(serde_json::json!({ "manager": null, "reason": "not in the reviewing departments" })),
            )
            .await?;
        }
    }
    touch(&txn, i.id).await?;
    let out = updated(&txn, i.id).await?;
    txn.commit().await?;
    if !d.added.is_empty() {
        notify::send(
            &state,
            req.id,
            uuid,
            notify::Event::Routed {
                departments: d.added,
            },
        );
    }
    Ok(Json(out))
}

#[derive(Deserialize, ToSchema)]
pub struct ManagerRequest {
    pub id: i32,
    pub updated_at: DateTime<Utc>,
    /// A member of a reviewing department, or null to clear it.
    #[serde(default)]
    pub responsible_manager: Option<Uuid>,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/manager",
    request_body = ManagerRequest,
    responses((status = 200, body = Updated, description = "The responsible manager is set")),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn set_manager(
    State(state): State<Arc<AppState>>,
    Json(req): Json<ManagerRequest>,
) -> ApiResult<Json<Updated>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_MANAGE).await?;
    let txn = state.db.begin().await?;
    let (i, _) = workflow::load_for_review(&state, &txn, uuid, req.id, req.updated_at).await?;
    if let Some(m) = req.responsible_manager {
        let routed: Vec<i32> = departments::routings(&txn, i.id)
            .await?
            .iter()
            .map(|r| r.department_id)
            .collect();
        let is_member = !routed.is_empty()
            && department_member::Entity::find()
                .filter(department_member::Column::UserUuid.eq(m))
                .filter(department_member::Column::DepartmentId.is_in(routed))
                .one(&txn)
                .await?
                .is_some();
        if !is_member {
            return Err(LocalError::invalid_input(
                "responsible_manager must be a member of a department the idea is routed to",
            )
            .into());
        }
    }
    let assigned = (i.responsible_manager_uuid != req.responsible_manager)
        .then_some(req.responsible_manager)
        .flatten();
    if i.responsible_manager_uuid != req.responsible_manager {
        let mut row: idea::ActiveModel = i.clone().into();
        row.responsible_manager_uuid = Set(req.responsible_manager);
        row.update(&txn).await?;
        events::record(
            &txn,
            i.id,
            events::MANAGER_ASSIGNED,
            Some(uuid),
            Some(serde_json::json!({ "manager": req.responsible_manager })),
        )
        .await?;
    }
    let out = updated(&txn, i.id).await?;
    txn.commit().await?;
    if let Some(manager) = assigned {
        notify::send(&state, req.id, uuid, notify::Event::Assigned { manager });
    }
    Ok(Json(out))
}

#[derive(Deserialize, ToSchema)]
pub struct TrackingRequest {
    pub id: i32,
    pub updated_at: DateTime<Utc>,
    /// high, medium or low.
    pub priority: String,
    /// When the next step is expected (shown publicly).
    #[serde(default)]
    pub next_step_on: Option<NaiveDate>,
    /// Free text, as shown ("Q3 2026").
    #[serde(default)]
    pub est_start: Option<String>,
    #[serde(default)]
    pub est_completion: Option<String>,
    /// The project's own tracker; https only.
    #[serde(default)]
    pub project_url: Option<String>,
    /// Only while in implementation; changes the pathway chosen there.
    #[serde(default)]
    pub implementation_path: Option<String>,
}

/// An https link with no spaces, or none.
fn clean_url(url: Option<&str>) -> LocalResult<Option<String>> {
    let Some(u) = form::optional(url, "project_url", URL_MAX)? else {
        return Ok(None);
    };
    if !u.starts_with("https://")
        || u.len() <= "https://".len()
        || u.chars().any(char::is_whitespace)
    {
        return Err(LocalError::invalid_input(
            "project_url must be an https:// link",
        ));
    }
    Ok(Some(u))
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/tracking",
    request_body = TrackingRequest,
    responses((status = 200, body = Updated, description = "The tracking fields are saved")),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn update_tracking(
    State(state): State<Arc<AppState>>,
    Json(req): Json<TrackingRequest>,
) -> ApiResult<Json<Updated>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_MANAGE).await?;
    if !PRIORITIES.contains(&req.priority.as_str()) {
        return Err(LocalError::invalid_input("priority must be high, medium or low").into());
    }
    let est_start = form::optional(req.est_start.as_deref(), "est_start", EST_MAX)?;
    let est_completion = form::optional(req.est_completion.as_deref(), "est_completion", EST_MAX)?;
    let project_url = clean_url(req.project_url.as_deref())?;
    let path = form::optional(
        req.implementation_path.as_deref(),
        "implementation_path",
        20,
    )?;

    let txn = state.db.begin().await?;
    let (i, _) = workflow::load_for_review(&state, &txn, uuid, req.id, req.updated_at).await?;
    let path_changed = path.is_some() && path != i.implementation_path;
    if path_changed {
        if i.stage != IMPLEMENTATION {
            return Err(LocalError::conflict(
                "TRANSITION_NOT_ALLOWED",
                Some("implementation_path"),
                "The pathway is chosen on moving to implementation, and changed only there.",
            )
            .into());
        }
        if !PATHWAYS.contains(&path.as_deref().unwrap_or_default()) {
            return Err(LocalError::invalid_input(format!(
                "implementation_path must be one of {}",
                PATHWAYS.join(", ")
            ))
            .into());
        }
    }

    let changed: Vec<&str> = [
        ("priority", i.priority != req.priority),
        ("next_step_on", i.next_step_on != req.next_step_on),
        ("est_start", i.est_start != est_start),
        ("est_completion", i.est_completion != est_completion),
        ("project_url", i.project_url != project_url),
    ]
    .into_iter()
    .filter_map(|(f, c)| c.then_some(f))
    .collect();
    if !changed.is_empty() || path_changed {
        let id = i.id;
        let mut row: idea::ActiveModel = i.into();
        row.priority = Set(req.priority);
        row.next_step_on = Set(req.next_step_on);
        row.est_start = Set(est_start);
        row.est_completion = Set(est_completion);
        row.project_url = Set(project_url);
        if path_changed {
            row.implementation_path = Set(path.clone());
        }
        row.update(&txn).await?;
        if !changed.is_empty() {
            events::record(
                &txn,
                id,
                events::TRACKING_UPDATED,
                Some(uuid),
                Some(serde_json::json!({ "fields": changed })),
            )
            .await?;
        }
        if path_changed {
            events::record(
                &txn,
                id,
                events::PATHWAY_SET,
                Some(uuid),
                Some(serde_json::json!({ "implementation_path": path })),
            )
            .await?;
        }
    }
    let out = updated(&txn, req.id).await?;
    txn.commit().await?;
    Ok(Json(out))
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn r(dep: i32, primary: bool) -> idea_routing::Model {
        idea_routing::Model {
            idea_id: 1,
            department_id: dep,
            is_primary: primary,
            routed_by: Uuid::nil(),
            created_at: Utc.with_ymd_and_hms(2026, 11, 25, 12, 0, 0).unwrap().into(),
        }
    }

    #[test]
    fn a_routing_diff_names_what_moves() {
        let current = [r(1, true), r(2, false)];
        assert_eq!(
            diff(&current, &[2, 3]),
            RouteDiff {
                removed: vec![1],
                added: vec![3],
                primary_changed: true
            }
        );
        assert_eq!(
            diff(&current, &[1, 2]),
            RouteDiff {
                removed: vec![],
                added: vec![],
                primary_changed: false
            }
        );
        assert_eq!(
            diff(&[], &[4]),
            RouteDiff {
                removed: vec![],
                added: vec![4],
                primary_changed: true
            }
        );
        assert!(diff(&current, &[]).primary_changed);
    }

    #[test]
    fn project_links_are_https() {
        assert_eq!(
            clean_url(Some(" https://example.org/p/1 "))
                .unwrap()
                .as_deref(),
            Some("https://example.org/p/1")
        );
        assert_eq!(clean_url(Some("  ")).unwrap(), None);
        assert!(clean_url(Some("http://example.org")).is_err());
        assert!(clean_url(Some("javascript:alert(1)")).is_err());
        assert!(clean_url(Some("https://")).is_err());
        assert!(clean_url(Some("https://a b")).is_err());
    }

    #[test]
    fn the_priorities_match_the_schema() {
        let schema = include_str!("../../../sqitch/core/deploy/001_schema.sql");
        for p in PRIORITIES {
            assert!(schema.contains(&format!("'{p}'")), "{p}");
        }
    }
}
