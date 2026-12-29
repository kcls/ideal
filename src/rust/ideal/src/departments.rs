//! Review departments, their members, and who may work in an idea's
//! review workspace.
//!
//! `ideal.review.manage` (directors) covers every idea. `ideal.review.access`
//! (reviewers) covers the ideas routed to a department the caller is a
//! member of (TODO Q5).
//!
//! The admin (`ideal.reference.admin`) manages departments and their
//! members (TODO Q33, Q34). Departments are archived, never deleted.
//! Membership doesn't check the member's Odo role: the reviewer role is
//! assigned in odo-admin.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, Utc};
use odo_client::error::{ApiResult, LocalError, LocalResult};
use sea_orm::{
    ActiveModelTrait, ActiveValue::Set, ColumnTrait, ConnectionTrait, EntityTrait, QueryFilter,
    QueryOrder, QuerySelect, TransactionTrait,
};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::caller::{self, Caller};
use crate::entity::{department, department_member, idea, idea_routing};
use crate::lookup::{self, UserRef};
use crate::time::utc;
use crate::{AppState, events, form, perms, workflow};

pub const NAME_MAX: usize = 60;
pub const DESCRIPTION_MAX: usize = 500;

/// The departments `user` is a member of.
pub async fn of_member(db: &impl ConnectionTrait, user: Uuid) -> LocalResult<Vec<i32>> {
    Ok(department_member::Entity::find()
        .select_only()
        .column(department_member::Column::DepartmentId)
        .filter(department_member::Column::UserUuid.eq(user))
        .into_tuple::<i32>()
        .all(db)
        .await?)
}

/// An idea's routings, the primary first.
pub async fn routings(
    db: &impl ConnectionTrait,
    idea_id: i32,
) -> LocalResult<Vec<idea_routing::Model>> {
    Ok(idea_routing::Entity::find()
        .filter(idea_routing::Column::IdeaId.eq(idea_id))
        .order_by_desc(idea_routing::Column::IsPrimary)
        .order_by_asc(idea_routing::Column::CreatedAt)
        .all(db)
        .await?)
}

/// What the caller is to one idea's review.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ReviewRole {
    /// Holds `ideal.review.manage`.
    pub director: bool,
    /// A member of a department the idea is routed to.
    pub routed_member: bool,
}

impl ReviewRole {
    pub fn in_workspace(&self) -> bool {
        self.director || self.routed_member
    }
}

pub async fn review_role(state: &AppState, caller: Uuid, idea_id: i32) -> LocalResult<ReviewRole> {
    let director = caller::has_perm(state, perms::REVIEW_MANAGE).await?;
    let mine = of_member(&state.db, caller).await?;
    let routed_member = routings(&state.db, idea_id)
        .await?
        .iter()
        .any(|r| mine.contains(&r.department_id));
    Ok(ReviewRole {
        director,
        routed_member,
    })
}

/// Refuse a caller outside the idea's review workspace.
pub async fn require_workspace(
    state: &AppState,
    caller: Uuid,
    idea_id: i32,
) -> LocalResult<ReviewRole> {
    let role = review_role(state, caller, idea_id).await?;
    if role.in_workspace() {
        Ok(role)
    } else {
        Err(LocalError::permission_denied(
            "the review workspace of an idea not routed to your departments",
            None,
        ))
    }
}

/// A department as an idea shows it.
#[derive(Serialize, ToSchema, Clone, Debug, PartialEq, Eq)]
pub struct RoutedDepartment {
    pub id: i32,
    pub name: String,
    pub is_primary: bool,
}

/// The departments each of `idea_ids` is routed to, primary first.
pub async fn routed_departments(
    db: &impl ConnectionTrait,
    idea_ids: &[i32],
) -> LocalResult<HashMap<i32, Vec<RoutedDepartment>>> {
    if idea_ids.is_empty() {
        return Ok(HashMap::new());
    }
    let rows = idea_routing::Entity::find()
        .find_also_related(department::Entity)
        .filter(idea_routing::Column::IdeaId.is_in(idea_ids.to_vec()))
        .order_by_desc(idea_routing::Column::IsPrimary)
        .order_by_asc(idea_routing::Column::CreatedAt)
        .all(db)
        .await?;
    let mut out: HashMap<i32, Vec<RoutedDepartment>> = HashMap::new();
    for (r, d) in rows {
        if let Some(d) = d {
            out.entry(r.idea_id).or_default().push(RoutedDepartment {
                id: d.id,
                name: d.name,
                is_primary: r.is_primary,
            });
        }
    }
    Ok(out)
}

#[derive(Serialize, ToSchema)]
pub struct DepartmentRow {
    pub id: i32,
    pub name: String,
    pub description: Option<String>,
    pub is_active: bool,
    pub members: Vec<UserRef>,
    /// Whether the caller is a member.
    pub mine: bool,
    /// For `department/update`.
    pub updated_at: DateTime<Utc>,
}

#[derive(Serialize, ToSchema)]
pub struct DepartmentList {
    pub rows: Vec<DepartmentRow>,
}

#[derive(Deserialize, ToSchema, Default)]
pub struct ListDepartmentsRequest {
    /// Include archived departments, which older ideas may still name.
    #[serde(default)]
    pub include_inactive: bool,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/department/list",
    request_body = ListDepartmentsRequest,
    responses((status = 200, body = DepartmentList, description = "Review departments and their members, by name")),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn list_departments(
    State(state): State<Arc<AppState>>,
    req: Option<Json<ListDepartmentsRequest>>,
) -> ApiResult<Json<DepartmentList>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_ACCESS).await?;
    let req = req.map(|Json(r)| r).unwrap_or_default();

    let mut query = department::Entity::find();
    if !req.include_inactive {
        query = query.filter(department::Column::IsActive.eq(true));
    }
    let departments = query
        .order_by_asc(department::Column::Name)
        .all(&state.db)
        .await?;
    let rows = rows(&state, uuid, departments).await?;
    Ok(Json(DepartmentList { rows }))
}

/// `departments` as the API shows them to `caller`, with their members.
async fn rows(
    state: &AppState,
    caller: Uuid,
    departments: Vec<department::Model>,
) -> LocalResult<Vec<DepartmentRow>> {
    let members = department_member::Entity::find()
        .filter(
            department_member::Column::DepartmentId
                .is_in(departments.iter().map(|d| d.id).collect::<Vec<_>>()),
        )
        .all(&state.db)
        .await?;
    let names = lookup::names(state, members.iter().map(|m| m.user_uuid)).await;

    Ok(departments
        .into_iter()
        .map(|d| {
            let mut ms: Vec<UserRef> = members
                .iter()
                .filter(|m| m.department_id == d.id)
                .map(|m| lookup::user_ref(&names, m.user_uuid))
                .collect();
            ms.sort_by(|a, b| a.display_name.cmp(&b.display_name));
            DepartmentRow {
                mine: ms.iter().any(|m| m.uuid == caller),
                id: d.id,
                name: d.name,
                description: d.description,
                is_active: d.is_active,
                members: ms,
                updated_at: utc(d.updated_at),
            }
        })
        .collect())
}

/// One department as the API shows it.
async fn row(state: &AppState, caller: Uuid, id: i32) -> LocalResult<DepartmentRow> {
    let d = department::Entity::find_by_id(id)
        .one(&state.db)
        .await?
        .ok_or_else(|| LocalError::not_found("department"))?;
    rows(state, caller, vec![d])
        .await?
        .pop()
        .ok_or_else(|| LocalError::internal("department row lost"))
}

fn yes() -> bool {
    true
}

/// What an admin sets on a department. An update sends every field.
#[derive(Deserialize, ToSchema, Clone, Debug)]
pub struct DepartmentFields {
    pub name: String,
    #[serde(default)]
    pub description: Option<String>,
    /// An archived department takes no new routings; ideas already routed
    /// to it keep it.
    #[serde(default = "yes")]
    pub is_active: bool,
}

/// The name and description after their checks.
fn clean_department(f: &DepartmentFields) -> LocalResult<(String, Option<String>)> {
    Ok((
        form::required(&f.name, "name", 1, NAME_MAX)?,
        form::optional(f.description.as_deref(), "description", DESCRIPTION_MAX)?,
    ))
}

fn name_taken(e: sea_orm::DbErr) -> LocalError {
    form::unique(
        e,
        "DEPARTMENT_EXISTS",
        "name",
        "A department with that name already exists.",
    )
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/department/create",
    request_body = DepartmentFields,
    responses(
        (status = 200, body = DepartmentRow, description = "The new department, without members"),
        (status = 409, description = "DEPARTMENT_EXISTS: the name is taken, ignoring case"),
    ),
    security(("bearer" = [])),
    tag = "admin"
)]
pub async fn create_department(
    State(state): State<Arc<AppState>>,
    Json(req): Json<DepartmentFields>,
) -> ApiResult<Json<DepartmentRow>> {
    let Caller { uuid } = caller::authorize(&state, perms::REFERENCE_ADMIN).await?;
    let (name, description) = clean_department(&req)?;
    let d = department::ActiveModel {
        name: Set(name),
        description: Set(description),
        is_active: Set(req.is_active),
        ..Default::default()
    }
    .insert(&state.db)
    .await
    .map_err(name_taken)?;
    Ok(Json(row(&state, uuid, d.id).await?))
}

#[derive(Deserialize, ToSchema)]
pub struct UpdateDepartmentRequest {
    pub id: i32,
    /// The `updated_at` the caller read; refused (`DEPARTMENT_CHANGED`) if
    /// the department has changed since.
    pub updated_at: DateTime<Utc>,
    #[serde(flatten)]
    pub fields: DepartmentFields,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/department/update",
    request_body = UpdateDepartmentRequest,
    responses(
        (status = 200, body = DepartmentRow, description = "The department, as saved"),
        (status = 409, description = "DEPARTMENT_CHANGED: changed since read; DEPARTMENT_EXISTS: the name is taken"),
    ),
    security(("bearer" = [])),
    tag = "admin"
)]
pub async fn update_department(
    State(state): State<Arc<AppState>>,
    Json(req): Json<UpdateDepartmentRequest>,
) -> ApiResult<Json<DepartmentRow>> {
    let Caller { uuid } = caller::authorize(&state, perms::REFERENCE_ADMIN).await?;
    let (name, description) = clean_department(&req.fields)?;

    let txn = state.db.begin().await?;
    let found = department::Entity::find_by_id(req.id)
        .lock_exclusive()
        .one(&txn)
        .await?
        .ok_or_else(|| LocalError::not_found("department"))?;
    if utc(found.updated_at) != req.updated_at {
        return Err(LocalError::conflict(
            "DEPARTMENT_CHANGED",
            None,
            "This department was changed by someone else. Reload it and try again.",
        )
        .into());
    }
    let mut d: department::ActiveModel = found.into();
    d.name = Set(name);
    d.description = Set(description);
    d.is_active = Set(req.fields.is_active);
    d.update(&txn).await.map_err(name_taken)?;
    txn.commit().await?;
    Ok(Json(row(&state, uuid, req.id).await?))
}

#[derive(Deserialize, ToSchema)]
pub struct MemberRequest {
    pub department_id: i32,
    /// An Odo user (`user/search` in odo-auth finds them).
    pub user_uuid: Uuid,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/department/member/add",
    request_body = MemberRequest,
    responses(
        (status = 200, body = DepartmentRow, description = "The department with its members; adding a member twice changes nothing"),
    ),
    security(("bearer" = [])),
    tag = "admin"
)]
pub async fn add_member(
    State(state): State<Arc<AppState>>,
    Json(req): Json<MemberRequest>,
) -> ApiResult<Json<DepartmentRow>> {
    let Caller { uuid } = caller::authorize(&state, perms::REFERENCE_ADMIN).await?;
    department::Entity::find_by_id(req.department_id)
        .one(&state.db)
        .await?
        .ok_or_else(|| LocalError::not_found("department"))?;
    let known = state
        .auth_client
        .fetch_display_names_by_uuid(&[req.user_uuid], false)
        .await?;
    if !known.contains_key(&req.user_uuid) {
        return Err(LocalError::invalid_input("user_uuid is not a known user").into());
    }
    department_member::Entity::insert(department_member::ActiveModel {
        department_id: Set(req.department_id),
        user_uuid: Set(req.user_uuid),
        added_by: Set(uuid),
        ..Default::default()
    })
    .on_conflict_do_nothing()
    .exec(&state.db)
    .await?;
    Ok(Json(row(&state, uuid, req.department_id).await?))
}

#[derive(Serialize, ToSchema)]
pub struct MemberRemoved {
    pub department: DepartmentRow,
    /// Open ideas the member was responsible manager of, and no longer is:
    /// none of the departments reviewing them has them now (TODO Q25).
    pub cleared_manager: Vec<i32>,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/department/member/remove",
    request_body = MemberRequest,
    responses(
        (status = 200, body = MemberRemoved, description = "The department with its members, and the ideas that lost their responsible manager"),
        (status = 404, description = "Not a member"),
    ),
    security(("bearer" = [])),
    tag = "admin"
)]
pub async fn remove_member(
    State(state): State<Arc<AppState>>,
    Json(req): Json<MemberRequest>,
) -> ApiResult<Json<MemberRemoved>> {
    let Caller { uuid } = caller::authorize(&state, perms::REFERENCE_ADMIN).await?;
    let txn = state.db.begin().await?;
    let removed = department_member::Entity::delete_by_id((req.department_id, req.user_uuid))
        .exec(&txn)
        .await?;
    if removed.rows_affected == 0 {
        return Err(LocalError::not_found("department member").into());
    }
    let cleared_manager = clear_stranded_manager(&txn, uuid, req.user_uuid).await?;
    txn.commit().await?;
    Ok(Json(MemberRemoved {
        department: row(&state, uuid, req.department_id).await?,
        cleared_manager,
    }))
}

/// Clear `manager` as responsible manager of the open ideas none of whose
/// reviewing departments has them as a member, as rerouting does (TODO
/// Q25). Returns those ideas.
async fn clear_stranded_manager(
    txn: &impl ConnectionTrait,
    actor: Uuid,
    manager: Uuid,
) -> LocalResult<Vec<i32>> {
    let theirs: HashSet<i32> = of_member(txn, manager).await?.into_iter().collect();
    let managed = idea::Entity::find()
        .filter(idea::Column::ResponsibleManagerUuid.eq(manager))
        .filter(idea::Column::DeletedAt.is_null())
        .lock_exclusive()
        .all(txn)
        .await?;
    let mut cleared = Vec::new();
    for i in managed {
        if !workflow::is_open(&i.stage) {
            continue;
        }
        let routed = routings(txn, i.id).await?;
        if routed.iter().any(|r| theirs.contains(&r.department_id)) {
            continue;
        }
        let id = i.id;
        let mut row: idea::ActiveModel = i.into();
        row.responsible_manager_uuid = Set(None);
        row.update(txn).await?;
        events::record(
            txn,
            id,
            events::MANAGER_ASSIGNED,
            Some(actor),
            Some(serde_json::json!({ "manager": null, "reason": "not in the reviewing departments" })),
        )
        .await?;
        cleared.push(id);
    }
    Ok(cleared)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn department_fields_are_trimmed_and_bounded() {
        let f = |name: &str, description: Option<&str>| DepartmentFields {
            name: name.into(),
            description: description.map(String::from),
            is_active: true,
        };
        assert_eq!(
            clean_department(&f(" ITS Infrastructure ", Some(" "))).unwrap(),
            ("ITS Infrastructure".into(), None)
        );
        assert!(clean_department(&f("", None)).is_err());
        assert!(clean_department(&f(&"x".repeat(NAME_MAX + 1), None)).is_err());
        assert!(clean_department(&f("A", Some(&"x".repeat(DESCRIPTION_MAX + 1)))).is_err());
    }
}
