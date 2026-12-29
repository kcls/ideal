//! Ideas: submitting, reading, editing, withdrawing, finding them, and
//! supporting and following them.
//!
//! Who sees what: every user with `ideal.access` reads every idea except
//! withdrawn ones (gone for everyone) and hidden ones (moderators only).
//! Editing is the author's while the idea is Submitted, and a director's
//! (`ideal.review.manage`) at any time; withdrawing is the author's while
//! it is Submitted (TODO Q7).

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, NaiveDate, Utc};
use odo_client::error::{ApiResult, LocalError, LocalResult};
use odo_service::admin::{Page, Paginated};
use sea_orm::sea_query::Expr;
use sea_orm::{
    ActiveModelTrait, ActiveValue::Set, ColumnTrait, Condition, ConnectionTrait, DbBackend,
    EntityTrait, FromQueryResult, Order, PaginatorTrait, QueryFilter, QueryOrder, QuerySelect,
    Statement, TransactionTrait,
};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::caller::{self, Caller};
use crate::departments::{self, RoutedDepartment};
use crate::entity::{
    attachment, category, idea, idea_follow, idea_goal, idea_support, strategic_goal,
};
use crate::lookup::{self, OrgUnitRef, UserRef};
use crate::moderation::{self, Moderation};
use crate::time::utc;
use crate::{AppState, events, form, perms, stage};

pub const TITLE_MIN: usize = 3;
pub const TITLE_MAX: usize = 120;
pub const SUMMARY_MIN: usize = 3;
pub const SUMMARY_MAX: usize = 300;
pub const DETAILS_MAX: usize = 8000;
pub const PROBLEM_MAX: usize = 2000;
pub const BENEFICIARY_MAX: usize = 500;
pub const GOALS_MAX: usize = 4;

/// Similar-title matches below this trigram similarity are noise.
const SIMILAR_THRESHOLD: f32 = 0.3;
const SIMILAR_LIMIT: i64 = 5;

odo_service::page_type!(IdeaPage, IdeaSummary, "One page of ideas.");

// ---------------------------------------------------------------------------
// Shapes
// ---------------------------------------------------------------------------

#[derive(Serialize, ToSchema, Clone, Debug)]
pub struct CategoryRef {
    pub id: i32,
    pub name: String,
    /// odo-asset file to show as the idea's cover.
    pub cover_file_uuid: Option<Uuid>,
}

#[derive(Serialize, ToSchema, Clone, Debug)]
pub struct GoalRef {
    pub id: i32,
    pub code: String,
    pub label: String,
}

/// An idea in a list.
#[derive(Serialize, ToSchema, Debug)]
pub struct IdeaSummary {
    pub id: i32,
    pub title: String,
    pub summary: String,
    pub category: CategoryRef,
    pub stage: String,
    /// Where it would start; the root means system-wide.
    pub impact: OrgUnitRef,
    /// The departments reviewing it, the primary first.
    pub departments: Vec<RoutedDepartment>,
    pub author: UserRef,
    pub support_count: i64,
    /// Visible comments.
    pub comment_count: i64,
    /// Whether the caller supports it.
    pub supported: bool,
    /// Only moderators see hidden ideas, and only with `include_hidden`.
    pub hidden: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Serialize, ToSchema, Debug)]
pub struct AttachmentRow {
    pub id: i32,
    /// The odo-asset file: fetch it from odo-asset by this uuid.
    pub file_uuid: Uuid,
    pub filename: String,
    pub content_type: String,
    pub size_bytes: i64,
    pub uploaded_by: UserRef,
    pub created_at: DateTime<Utc>,
}

/// One idea, in full.
#[derive(Serialize, ToSchema, Debug)]
pub struct IdeaDetail {
    #[serde(flatten)]
    pub summary: IdeaSummary,
    pub details: Option<String>,
    pub problem_opportunity: Option<String>,
    pub beneficiary: Option<String>,
    pub goals: Vec<GoalRef>,
    pub stage_entered_at: DateTime<Utc>,
    pub implementation_path: Option<String>,
    /// When the next step is expected.
    pub next_step_on: Option<NaiveDate>,
    pub est_start: Option<String>,
    pub est_completion: Option<String>,
    pub project_url: Option<String>,
    pub attachments: Vec<AttachmentRow>,
    /// The manager responsible for its feasibility review and scoping.
    pub responsible_manager: Option<UserRef>,
    /// Whether the caller follows it.
    pub following: bool,
    /// Whether the caller may edit it, or withdraw it (the API checks).
    pub can_edit: bool,
    pub can_withdraw: bool,
    /// Why it is hidden, when it is: only moderators see a hidden idea.
    pub moderation: Option<Moderation>,
}

/// What a submitter fills in. An update sends every field.
#[derive(Deserialize, ToSchema, Clone, Debug)]
pub struct IdeaFields {
    pub title: String,
    pub summary: String,
    #[serde(default)]
    pub details: Option<String>,
    #[serde(default)]
    pub problem_opportunity: Option<String>,
    #[serde(default)]
    pub beneficiary: Option<String>,
    pub category_id: i32,
    /// The org unit where it would start: the root for system-wide, a
    /// Region, or a single location.
    pub impact_org_unit: Uuid,
    #[serde(default)]
    pub goal_ids: Vec<i32>,
}

/// The fields after their checks.
#[derive(Debug, PartialEq)]
struct Clean {
    title: String,
    summary: String,
    details: Option<String>,
    problem_opportunity: Option<String>,
    beneficiary: Option<String>,
    category_id: i32,
    impact_org_unit: Uuid,
    goal_ids: Vec<i32>,
}

fn clean(f: &IdeaFields) -> LocalResult<Clean> {
    let mut goal_ids = f.goal_ids.clone();
    goal_ids.sort_unstable();
    goal_ids.dedup();
    if goal_ids.len() > GOALS_MAX {
        return Err(LocalError::invalid_input(format!(
            "goal_ids may name at most {GOALS_MAX} goals"
        )));
    }
    Ok(Clean {
        title: form::required(&f.title, "title", TITLE_MIN, TITLE_MAX)?,
        summary: form::required(&f.summary, "summary", SUMMARY_MIN, SUMMARY_MAX)?,
        details: form::optional(f.details.as_deref(), "details", DETAILS_MAX)?,
        problem_opportunity: form::optional(
            f.problem_opportunity.as_deref(),
            "problem_opportunity",
            PROBLEM_MAX,
        )?,
        beneficiary: form::optional(f.beneficiary.as_deref(), "beneficiary", BENEFICIARY_MAX)?,
        category_id: f.category_id,
        impact_org_unit: f.impact_org_unit,
        goal_ids,
    })
}

// ---------------------------------------------------------------------------
// Rules
// ---------------------------------------------------------------------------

/// May `caller` edit `idea`? Its author while it is Submitted; a director
/// (`ideal.review.manage`) at any time (TODO Q7).
pub fn may_edit(idea: &idea::Model, caller: Uuid, is_director: bool) -> bool {
    is_director || (idea.author_uuid == caller && idea.stage == stage::SUBMITTED)
}

/// May `caller` withdraw `idea`? Only its author, while it is Submitted.
pub fn may_withdraw(idea: &idea::Model, caller: Uuid) -> bool {
    idea.author_uuid == caller && idea.stage == stage::SUBMITTED
}

/// Refuse an edit (or attachment change) `caller` may not make: a stranger
/// lacks the permission; the author of an idea under review hits a locked
/// idea.
pub fn require_edit(idea: &idea::Model, caller: Uuid, is_director: bool) -> LocalResult<()> {
    if may_edit(idea, caller, is_director) {
        Ok(())
    } else if idea.author_uuid == caller {
        Err(LocalError::conflict(
            "IDEA_LOCKED",
            None,
            "This idea is under review, so its author can no longer change it.",
        ))
    } else {
        Err(LocalError::permission_denied(perms::REVIEW_MANAGE, None))
    }
}

/// The idea, if the caller may see it: not withdrawn, and not hidden
/// unless they moderate.
pub async fn find_visible(
    db: &impl ConnectionTrait,
    id: i32,
    sees_hidden: bool,
) -> LocalResult<idea::Model> {
    seen(idea::Entity::find_by_id(id).one(db).await?, sees_hidden)
}

/// `find_visible`, locking the row for the rest of the transaction, for a
/// write that checks what it read.
pub async fn find_visible_for_update(
    db: &impl ConnectionTrait,
    id: i32,
    sees_hidden: bool,
) -> LocalResult<idea::Model> {
    seen(
        idea::Entity::find_by_id(id)
            .lock_exclusive()
            .one(db)
            .await?,
        sees_hidden,
    )
}

fn seen(found: Option<idea::Model>, sees_hidden: bool) -> LocalResult<idea::Model> {
    match found {
        Some(i) if i.deleted_at.is_none() && (i.hidden_at.is_none() || sees_hidden) => Ok(i),
        _ => Err(LocalError::not_found("idea")),
    }
}

/// `find_visible` for the calling user.
pub async fn visible(state: &AppState, id: i32) -> LocalResult<idea::Model> {
    let sees_hidden = caller::has_perm(state, perms::MODERATE).await?;
    find_visible(&state.db, id, sees_hidden).await
}

// ---------------------------------------------------------------------------
// Decoration: what a response shows beyond the idea row
// ---------------------------------------------------------------------------

/// Count rows of `table` per idea in `ids` (`extra`: more conditions on
/// the counted rows).
async fn counts(
    db: &impl ConnectionTrait,
    table: &str,
    ids: &[i32],
    extra: &str,
) -> LocalResult<HashMap<i32, i64>> {
    if ids.is_empty() {
        return Ok(HashMap::new());
    }
    let sql = format!(
        "SELECT idea_id, count(*) AS n FROM ideal.{table} \
         WHERE idea_id = ANY($1) {extra} GROUP BY idea_id"
    );
    let rows = db
        .query_all_raw(Statement::from_sql_and_values(
            DbBackend::Postgres,
            sql,
            [ids.to_vec().into()],
        ))
        .await?;
    let mut out = HashMap::new();
    for r in rows {
        out.insert(r.try_get::<i32>("", "idea_id")?, r.try_get::<i64>("", "n")?);
    }
    Ok(out)
}

/// Comments that count: not deleted, not hidden.
const VISIBLE_COMMENTS: &str = "AND deleted_at IS NULL AND hidden_at IS NULL";

/// Summaries for `ideas`, in their order.
pub async fn summaries(
    state: &AppState,
    caller: Uuid,
    ideas: Vec<idea::Model>,
) -> LocalResult<Vec<IdeaSummary>> {
    let ids: Vec<i32> = ideas.iter().map(|i| i.id).collect();
    let category_ids: Vec<i32> = ideas.iter().map(|i| i.category_id).collect();
    let categories: HashMap<i32, category::Model> = category::Entity::find()
        .filter(category::Column::Id.is_in(category_ids))
        .all(&state.db)
        .await?
        .into_iter()
        .map(|c| (c.id, c))
        .collect();
    let supports = counts(&state.db, "idea_support", &ids, "").await?;
    let comments = counts(&state.db, "comment", &ids, VISIBLE_COMMENTS).await?;
    let supported: HashSet<i32> = idea_support::Entity::find()
        .select_only()
        .column(idea_support::Column::IdeaId)
        .filter(idea_support::Column::IdeaId.is_in(ids.clone()))
        .filter(idea_support::Column::UserUuid.eq(caller))
        .into_tuple::<i32>()
        .all(&state.db)
        .await?
        .into_iter()
        .collect();
    let mut routed = departments::routed_departments(&state.db, &ids).await?;
    let names = lookup::names(state, ideas.iter().map(|i| i.author_uuid)).await;
    let labels = lookup::labels(state, ideas.iter().map(|i| i.impact_org_unit)).await;
    let root = lookup::root_unit(state).await.ok();

    ideas
        .into_iter()
        .map(|i| {
            let c = categories
                .get(&i.category_id)
                .ok_or_else(|| LocalError::internal(format!("idea {} has no category", i.id)))?;
            Ok(IdeaSummary {
                id: i.id,
                category: CategoryRef {
                    id: c.id,
                    name: c.name.clone(),
                    cover_file_uuid: c.cover_file_uuid,
                },
                stage: i.stage,
                impact: lookup::org_unit_ref(&labels, root, i.impact_org_unit),
                departments: routed.remove(&i.id).unwrap_or_default(),
                author: lookup::user_ref(&names, i.author_uuid),
                support_count: supports.get(&i.id).copied().unwrap_or(0),
                comment_count: comments.get(&i.id).copied().unwrap_or(0),
                supported: supported.contains(&i.id),
                hidden: i.hidden_at.is_some(),
                created_at: utc(i.created_at),
                updated_at: utc(i.updated_at),
                title: i.title,
                summary: i.summary,
            })
        })
        .collect()
}

/// The full view of one idea.
pub async fn detail(state: &AppState, caller: Uuid, i: idea::Model) -> LocalResult<IdeaDetail> {
    let is_director = caller::has_perm(state, perms::REVIEW_MANAGE).await?;
    let can_edit = may_edit(&i, caller, is_director);
    let can_withdraw = may_withdraw(&i, caller);

    let goals = strategic_goal::Entity::find()
        .inner_join(idea_goal::Entity)
        .filter(idea_goal::Column::IdeaId.eq(i.id))
        .order_by_asc(strategic_goal::Column::DisplayOrder)
        .all(&state.db)
        .await?
        .into_iter()
        .map(|g| GoalRef {
            id: g.id,
            code: g.code,
            label: g.label,
        })
        .collect();
    let files = attachment::Entity::find()
        .filter(attachment::Column::IdeaId.eq(i.id))
        .filter(attachment::Column::DeletedAt.is_null())
        .order_by_asc(attachment::Column::CreatedAt)
        .all(&state.db)
        .await?;
    let names = lookup::names(
        state,
        files
            .iter()
            .map(|a| a.uploaded_by)
            .chain(i.responsible_manager_uuid)
            .chain(i.hidden_by),
    )
    .await;
    let responsible_manager = i
        .responsible_manager_uuid
        .map(|m| lookup::user_ref(&names, m));
    let moderation = moderation::of(
        i.hidden_at,
        i.hidden_by,
        i.hidden_reason.as_deref(),
        i.hidden_note.as_deref(),
        &names,
    );
    let attachments = files
        .into_iter()
        .map(|a| AttachmentRow {
            id: a.id,
            file_uuid: a.file_uuid,
            filename: a.filename,
            content_type: a.content_type,
            size_bytes: a.size_bytes,
            uploaded_by: lookup::user_ref(&names, a.uploaded_by),
            created_at: utc(a.created_at),
        })
        .collect();
    let following = idea_follow::Entity::find_by_id((i.id, caller))
        .one(&state.db)
        .await?
        .is_some();

    let extra = (
        i.details.clone(),
        i.problem_opportunity.clone(),
        i.beneficiary.clone(),
        utc(i.stage_entered_at),
        i.implementation_path.clone(),
        i.next_step_on,
        i.est_start.clone(),
        i.est_completion.clone(),
        i.project_url.clone(),
    );
    let summary = summaries(state, caller, vec![i])
        .await?
        .pop()
        .ok_or_else(|| LocalError::internal("summary lost"))?;
    Ok(IdeaDetail {
        summary,
        details: extra.0,
        problem_opportunity: extra.1,
        beneficiary: extra.2,
        goals,
        stage_entered_at: extra.3,
        implementation_path: extra.4,
        next_step_on: extra.5,
        est_start: extra.6,
        est_completion: extra.7,
        project_url: extra.8,
        attachments,
        responsible_manager,
        following,
        can_edit,
        can_withdraw,
        moderation,
    })
}

// ---------------------------------------------------------------------------
// Reference checks
// ---------------------------------------------------------------------------

/// The category, goals and org unit must exist, and the category and
/// goals be active, unless the idea already has them (an edit may keep a
/// category or goal that has since been retired).
async fn check_refs(
    state: &AppState,
    c: &Clean,
    existing: Option<(&idea::Model, &[i32])>,
) -> LocalResult<()> {
    let keeps_category = existing.is_some_and(|(i, _)| i.category_id == c.category_id);
    let cat = category::Entity::find_by_id(c.category_id)
        .one(&state.db)
        .await?
        .ok_or_else(|| LocalError::invalid_input("category_id is not a known category"))?;
    if !cat.is_active && !keeps_category {
        return Err(LocalError::invalid_input(
            "category_id names a category that is no longer offered",
        ));
    }

    let kept: HashSet<i32> = existing
        .map(|(_, goals)| goals.iter().copied().collect())
        .unwrap_or_default();
    let goals = strategic_goal::Entity::find()
        .filter(strategic_goal::Column::Id.is_in(c.goal_ids.clone()))
        .all(&state.db)
        .await?;
    for id in &c.goal_ids {
        match goals.iter().find(|g| g.id == *id) {
            None => {
                return Err(LocalError::invalid_input(format!(
                    "goal_ids: {id} is not a known goal"
                )));
            }
            Some(g) if !g.is_active && !kept.contains(id) => {
                return Err(LocalError::invalid_input(format!(
                    "goal_ids: {id} is no longer offered"
                )));
            }
            Some(_) => {}
        }
    }

    let keeps_unit = existing.is_some_and(|(i, _)| i.impact_org_unit == c.impact_org_unit);
    if !keeps_unit {
        lookup::require_org_unit(state, c.impact_org_unit, "impact_org_unit").await?;
    }
    Ok(())
}

async fn goal_ids(db: &impl ConnectionTrait, idea_id: i32) -> LocalResult<Vec<i32>> {
    Ok(idea_goal::Entity::find()
        .select_only()
        .column(idea_goal::Column::GoalId)
        .filter(idea_goal::Column::IdeaId.eq(idea_id))
        .into_tuple::<i32>()
        .all(db)
        .await?)
}

async fn set_goals(db: &impl ConnectionTrait, idea_id: i32, goals: &[i32]) -> LocalResult<()> {
    idea_goal::Entity::delete_many()
        .filter(idea_goal::Column::IdeaId.eq(idea_id))
        .exec(db)
        .await?;
    if !goals.is_empty() {
        idea_goal::Entity::insert_many(goals.iter().map(|g| idea_goal::ActiveModel {
            idea_id: Set(idea_id),
            goal_id: Set(*g),
        }))
        .exec(db)
        .await?;
    }
    Ok(())
}

/// Make `user` follow `idea_id` (no-op if they do).
pub async fn follow(db: &impl ConnectionTrait, idea_id: i32, user: Uuid) -> LocalResult<()> {
    idea_follow::Entity::insert(idea_follow::ActiveModel {
        idea_id: Set(idea_id),
        user_uuid: Set(user),
        ..Default::default()
    })
    .on_conflict_do_nothing()
    .exec(db)
    .await?;
    Ok(())
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

#[derive(Deserialize, ToSchema)]
pub struct IdeaId {
    pub id: i32,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/idea/create",
    request_body = IdeaFields,
    responses((status = 200, body = IdeaDetail, description = "The new idea, Submitted; its author follows it")),
    security(("bearer" = [])),
    tag = "ideas"
)]
pub async fn create_idea(
    State(state): State<Arc<AppState>>,
    Json(fields): Json<IdeaFields>,
) -> ApiResult<Json<IdeaDetail>> {
    let Caller { uuid } = caller::authorize(&state, perms::IDEA_WRITE).await?;
    let c = clean(&fields)?;
    check_refs(&state, &c, None).await?;

    let txn = state.db.begin().await?;
    let row = idea::ActiveModel {
        title: Set(c.title),
        summary: Set(c.summary),
        details: Set(c.details),
        problem_opportunity: Set(c.problem_opportunity),
        beneficiary: Set(c.beneficiary),
        category_id: Set(c.category_id),
        impact_org_unit: Set(c.impact_org_unit),
        author_uuid: Set(uuid),
        ..Default::default()
    }
    .insert(&txn)
    .await?;
    set_goals(&txn, row.id, &c.goal_ids).await?;
    follow(&txn, row.id, uuid).await?;
    events::record(&txn, row.id, events::SUBMITTED, Some(uuid), None).await?;
    txn.commit().await?;

    Ok(Json(detail(&state, uuid, row).await?))
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/idea/get",
    request_body = IdeaId,
    responses(
        (status = 200, body = IdeaDetail, description = "The idea"),
        (status = 404, description = "No such idea, withdrawn, or hidden from the caller"),
    ),
    security(("bearer" = [])),
    tag = "ideas"
)]
pub async fn get_idea(
    State(state): State<Arc<AppState>>,
    Json(req): Json<IdeaId>,
) -> ApiResult<Json<IdeaDetail>> {
    let Caller { uuid } = caller::authorize(&state, perms::ACCESS).await?;
    let i = visible(&state, req.id).await?;
    Ok(Json(detail(&state, uuid, i).await?))
}

#[derive(Deserialize, ToSchema)]
pub struct UpdateIdeaRequest {
    pub id: i32,
    /// The `updated_at` the caller read; refused (`IDEA_CHANGED`) if the
    /// idea has changed since.
    pub updated_at: DateTime<Utc>,
    #[serde(flatten)]
    pub fields: IdeaFields,
}

/// The fields an edit changed, for the history.
fn changed_fields(old: &idea::Model, old_goals: &[i32], new: &Clean) -> Vec<&'static str> {
    let mut sorted = old_goals.to_vec();
    sorted.sort_unstable();
    [
        ("title", old.title != new.title),
        ("summary", old.summary != new.summary),
        ("details", old.details != new.details),
        (
            "problem_opportunity",
            old.problem_opportunity != new.problem_opportunity,
        ),
        ("beneficiary", old.beneficiary != new.beneficiary),
        ("category_id", old.category_id != new.category_id),
        (
            "impact_org_unit",
            old.impact_org_unit != new.impact_org_unit,
        ),
        ("goal_ids", sorted != new.goal_ids),
    ]
    .into_iter()
    .filter_map(|(f, changed)| changed.then_some(f))
    .collect()
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/idea/update",
    request_body = UpdateIdeaRequest,
    responses(
        (status = 200, body = IdeaDetail, description = "The idea, as saved"),
        (status = 409, description = "IDEA_CHANGED: changed since read; IDEA_LOCKED: its author can't change it once it is under review"),
    ),
    security(("bearer" = [])),
    tag = "ideas"
)]
pub async fn update_idea(
    State(state): State<Arc<AppState>>,
    Json(req): Json<UpdateIdeaRequest>,
) -> ApiResult<Json<IdeaDetail>> {
    let Caller { uuid } = caller::authorize(&state, perms::IDEA_WRITE).await?;
    let is_director = caller::has_perm(&state, perms::REVIEW_MANAGE).await?;
    let c = clean(&req.fields)?;

    let txn = state.db.begin().await?;
    let sees_hidden = caller::has_perm(&state, perms::MODERATE).await?;
    let i = find_visible_for_update(&txn, req.id, sees_hidden).await?;
    require_edit(&i, uuid, is_director)?;
    if utc(i.updated_at) != req.updated_at {
        return Err(LocalError::conflict(
            "IDEA_CHANGED",
            None,
            "This idea was changed by someone else. Reload it and try again.",
        )
        .into());
    }
    let old_goals = goal_ids(&txn, i.id).await?;
    check_refs(&state, &c, Some((&i, &old_goals))).await?;

    let changed = changed_fields(&i, &old_goals, &c);
    if !changed.is_empty() {
        let mut row: idea::ActiveModel = i.into();
        row.title = Set(c.title);
        row.summary = Set(c.summary);
        row.details = Set(c.details);
        row.problem_opportunity = Set(c.problem_opportunity);
        row.beneficiary = Set(c.beneficiary);
        row.category_id = Set(c.category_id);
        row.impact_org_unit = Set(c.impact_org_unit);
        // Written even when only the goals changed, so the trigger stamps
        // updated_at and a concurrent editor's stale read is caught.
        row.update(&txn).await?;
        set_goals(&txn, req.id, &c.goal_ids).await?;
        events::record(
            &txn,
            req.id,
            events::EDITED,
            Some(uuid),
            Some(serde_json::json!({ "fields": changed })),
        )
        .await?;
    }
    txn.commit().await?;

    let i = find_visible(&state.db, req.id, sees_hidden).await?;
    Ok(Json(detail(&state, uuid, i).await?))
}

#[derive(Serialize, ToSchema)]
pub struct Done {
    pub success: bool,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/idea/withdraw",
    request_body = IdeaId,
    responses(
        (status = 200, body = Done, description = "Withdrawn: gone from every list and from idea/get"),
        (status = 409, description = "IDEA_LOCKED: only a Submitted idea can be withdrawn"),
    ),
    security(("bearer" = [])),
    tag = "ideas"
)]
pub async fn withdraw_idea(
    State(state): State<Arc<AppState>>,
    Json(req): Json<IdeaId>,
) -> ApiResult<Json<Done>> {
    let Caller { uuid } = caller::authorize(&state, perms::IDEA_WRITE).await?;
    let txn = state.db.begin().await?;
    let i = find_visible_for_update(&txn, req.id, false).await?;
    if !may_withdraw(&i, uuid) {
        return Err(if i.author_uuid == uuid {
            LocalError::conflict(
                "IDEA_LOCKED",
                None,
                "This idea is under review, so it can no longer be withdrawn.",
            )
        } else {
            LocalError::permission_denied("withdraw another user's idea", None)
        }
        .into());
    }
    let mut row: idea::ActiveModel = i.into();
    row.deleted_at = Set(Some(Utc::now().into()));
    row.deleted_by = Set(Some(uuid));
    row.update(&txn).await?;
    events::record(&txn, req.id, events::WITHDRAWN, Some(uuid), None).await?;
    txn.commit().await?;
    Ok(Json(Done { success: true }))
}

/// How a list is ordered.
#[derive(Deserialize, ToSchema, Clone, Copy, Debug, Default, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum IdeaSort {
    /// Newest first (the default without a search).
    #[default]
    Newest,
    /// Most recently changed first.
    Updated,
    /// Most supporters first.
    Supported,
    /// Most comments first.
    Discussed,
    /// Best search match first (the default with a search).
    Relevance,
}

#[derive(Deserialize, ToSchema, Default)]
pub struct ListIdeasRequest {
    /// Words to search for in titles, summaries and details
    /// (websearch syntax: "quoted phrases", -excluded, or).
    #[serde(default)]
    pub q: Option<String>,
    #[serde(default)]
    pub category_id: Option<i32>,
    /// Any of these stages.
    #[serde(default)]
    pub stages: Vec<String>,
    /// Ideas whose area of impact is this org unit or one below it.
    #[serde(default)]
    pub area: Option<Uuid>,
    /// Only the caller's own ideas.
    #[serde(default)]
    pub mine: bool,
    /// Only ideas the caller follows.
    #[serde(default)]
    pub following: bool,
    /// Moderators only: include hidden ideas.
    #[serde(default)]
    pub include_hidden: bool,
    #[serde(default)]
    pub sort_by: Option<IdeaSort>,
    #[serde(flatten)]
    pub page: Page,
}

/// The search text, if any: trimmed, blank as none.
fn search_text(q: Option<&str>) -> Option<&str> {
    q.map(str::trim).filter(|q| !q.is_empty())
}

/// The order a list uses: the requested one, or relevance when searching
/// and newest otherwise. Relevance without a search is newest.
fn effective_sort(requested: Option<IdeaSort>, searching: bool) -> IdeaSort {
    match (requested, searching) {
        (Some(IdeaSort::Relevance), false) => IdeaSort::Newest,
        (Some(s), _) => s,
        (None, true) => IdeaSort::Relevance,
        (None, false) => IdeaSort::Newest,
    }
}

const SEARCH_MATCH: &str = r#""idea"."search_vector" @@ websearch_to_tsquery('english', $1)"#;

#[utoipa::path(
    post,
    path = "/api/v1/ideal/idea/list",
    request_body = ListIdeasRequest,
    responses((status = 200, body = IdeaPage, description = "One page of ideas")),
    security(("bearer" = [])),
    tag = "ideas"
)]
pub async fn list_ideas(
    State(state): State<Arc<AppState>>,
    req: Option<Json<ListIdeasRequest>>,
) -> ApiResult<Json<IdeaPage>> {
    let Caller { uuid } = caller::authorize(&state, perms::ACCESS).await?;
    let req = req.map(|Json(r)| r).unwrap_or_default();

    let mut cond = Condition::all().add(idea::Column::DeletedAt.is_null());
    if !(req.include_hidden && caller::has_perm(&state, perms::MODERATE).await?) {
        cond = cond.add(idea::Column::HiddenAt.is_null());
    }
    let q = search_text(req.q.as_deref());
    if let Some(q) = q {
        cond = cond.add(Expr::cust_with_values(SEARCH_MATCH, [q.to_string()]));
    }
    if let Some(c) = req.category_id {
        cond = cond.add(idea::Column::CategoryId.eq(c));
    }
    if !req.stages.is_empty() {
        if let Some(bad) = req.stages.iter().find(|s| !stage::is_stage(s)) {
            return Err(LocalError::invalid_input(format!("stages: unknown stage {bad}")).into());
        }
        cond = cond.add(idea::Column::Stage.is_in(req.stages.clone()));
    }
    if let Some(area) = req.area {
        let units = state.org_client.descendant_uuids(&area).await?;
        cond = cond.add(idea::Column::ImpactOrgUnit.is_in(units));
    }
    if req.mine {
        cond = cond.add(idea::Column::AuthorUuid.eq(uuid));
    }
    if req.following {
        cond = cond.add(Expr::cust_with_values(
            r#"EXISTS (SELECT 1 FROM ideal.idea_follow f WHERE f.idea_id = "idea"."id" AND f.user_uuid = $1)"#,
            [uuid],
        ));
    }

    let query = idea::Entity::find().filter(cond);
    let total = query.clone().count(&state.db).await? as i64;

    let query = match effective_sort(req.sort_by, q.is_some()) {
        IdeaSort::Newest => query,
        IdeaSort::Updated => query.order_by_desc(idea::Column::UpdatedAt),
        IdeaSort::Supported => query.order_by(
            Expr::cust(
                r#"(SELECT count(*) FROM ideal.idea_support s WHERE s.idea_id = "idea"."id")"#,
            ),
            Order::Desc,
        ),
        IdeaSort::Discussed => query.order_by(
            Expr::cust(
                r#"(SELECT count(*) FROM ideal.comment c WHERE c.idea_id = "idea"."id" AND c.deleted_at IS NULL AND c.hidden_at IS NULL)"#,
            ),
            Order::Desc,
        ),
        IdeaSort::Relevance => query.order_by(
            Expr::cust_with_values(
                r#"ts_rank("idea"."search_vector", websearch_to_tsquery('english', $1))"#,
                [q.unwrap_or_default().to_string()],
            ),
            Order::Desc,
        ),
    };
    // Ties (and the newest sort itself) go newest first, then by id so
    // pages are stable.
    let rows = query
        .order_by_desc(idea::Column::CreatedAt)
        .order_by_desc(idea::Column::Id)
        .limit(req.page.limit())
        .offset(req.page.offset())
        .all(&state.db)
        .await?;

    let rows = summaries(&state, uuid, rows).await?;
    Ok(Json(Paginated::new(rows, total).into()))
}

#[derive(Deserialize, ToSchema)]
pub struct SimilarRequest {
    /// The title being typed.
    pub title: String,
    /// An idea to leave out (the one being edited).
    #[serde(default)]
    pub exclude_id: Option<i32>,
}

#[derive(Serialize, ToSchema, FromQueryResult)]
pub struct SimilarIdea {
    pub id: i32,
    pub title: String,
    pub stage: String,
    /// Trigram similarity of the titles, 0-1.
    pub score: f32,
}

#[derive(Serialize, ToSchema)]
pub struct SimilarIdeas {
    pub rows: Vec<SimilarIdea>,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/idea/similar",
    request_body = SimilarRequest,
    responses((status = 200, body = SimilarIdeas, description = "Up to five ideas with similar titles, closest first")),
    security(("bearer" = [])),
    tag = "ideas"
)]
pub async fn similar_ideas(
    State(state): State<Arc<AppState>>,
    Json(req): Json<SimilarRequest>,
) -> ApiResult<Json<SimilarIdeas>> {
    caller::authorize(&state, perms::ACCESS).await?;
    let title = req.title.trim();
    if title.chars().count() < TITLE_MIN {
        return Ok(Json(SimilarIdeas { rows: Vec::new() }));
    }
    let title: String = title.chars().take(TITLE_MAX).collect();
    // Hidden ideas never show here, even to moderators: this is the
    // submit form's "has this been suggested?" hint.
    let rows = SimilarIdea::find_by_statement(Statement::from_sql_and_values(
        DbBackend::Postgres,
        "SELECT id, title, stage, similarity(title, $1) AS score \
         FROM ideal.idea \
         WHERE deleted_at IS NULL AND hidden_at IS NULL \
           AND id <> $2 AND similarity(title, $1) > $3 \
         ORDER BY score DESC, id DESC LIMIT $4",
        [
            title.into(),
            req.exclude_id.unwrap_or(0).into(),
            SIMILAR_THRESHOLD.into(),
            SIMILAR_LIMIT.into(),
        ],
    ))
    .all(&state.db)
    .await?;
    Ok(Json(SimilarIdeas { rows }))
}

#[derive(Deserialize, ToSchema)]
pub struct SupportRequest {
    pub id: i32,
    /// true to support, false to withdraw support. Repeating either is a
    /// no-op.
    pub supported: bool,
}

#[derive(Serialize, ToSchema)]
pub struct SupportState {
    pub supported: bool,
    pub support_count: i64,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/idea/support",
    request_body = SupportRequest,
    responses((status = 200, body = SupportState, description = "The caller's support and the count")),
    security(("bearer" = [])),
    tag = "ideas"
)]
pub async fn support_idea(
    State(state): State<Arc<AppState>>,
    Json(req): Json<SupportRequest>,
) -> ApiResult<Json<SupportState>> {
    let Caller { uuid } = caller::authorize(&state, perms::IDEA_WRITE).await?;
    visible(&state, req.id).await?;
    if req.supported {
        idea_support::Entity::insert(idea_support::ActiveModel {
            idea_id: Set(req.id),
            user_uuid: Set(uuid),
            ..Default::default()
        })
        .on_conflict_do_nothing()
        .exec(&state.db)
        .await?;
    } else {
        idea_support::Entity::delete_by_id((req.id, uuid))
            .exec(&state.db)
            .await?;
    }
    let support_count = counts(&state.db, "idea_support", &[req.id], "")
        .await?
        .get(&req.id)
        .copied()
        .unwrap_or(0);
    Ok(Json(SupportState {
        supported: req.supported,
        support_count,
    }))
}

#[derive(Deserialize, ToSchema)]
pub struct FollowRequest {
    pub id: i32,
    /// true to follow (notifications about it), false to stop.
    pub following: bool,
}

#[derive(Serialize, ToSchema)]
pub struct FollowState {
    pub following: bool,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/idea/follow",
    request_body = FollowRequest,
    responses((status = 200, body = FollowState, description = "Whether the caller follows the idea")),
    security(("bearer" = [])),
    tag = "ideas"
)]
pub async fn follow_idea(
    State(state): State<Arc<AppState>>,
    Json(req): Json<FollowRequest>,
) -> ApiResult<Json<FollowState>> {
    let Caller { uuid } = caller::authorize(&state, perms::IDEA_WRITE).await?;
    visible(&state, req.id).await?;
    if req.following {
        follow(&state.db, req.id, uuid).await?;
    } else {
        idea_follow::Entity::delete_by_id((req.id, uuid))
            .exec(&state.db)
            .await?;
    }
    Ok(Json(FollowState {
        following: req.following,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn idea(author: Uuid, stage: &str) -> idea::Model {
        let t = Utc.with_ymd_and_hms(2026, 11, 25, 12, 0, 0).unwrap().into();
        idea::Model {
            id: 1,
            title: "Kiosks".into(),
            summary: "Self-checkout".into(),
            details: None,
            problem_opportunity: None,
            beneficiary: None,
            category_id: 1,
            impact_org_unit: Uuid::nil(),
            author_uuid: author,
            stage: stage.into(),
            stage_entered_at: t,
            priority: "medium".into(),
            responsible_manager_uuid: None,
            feasibility_due_on: None,
            next_step_on: None,
            implementation_path: None,
            est_start: None,
            est_completion: None,
            project_url: None,
            hidden_at: None,
            hidden_by: None,
            hidden_reason: None,
            hidden_note: None,
            deleted_at: None,
            deleted_by: None,
            created_at: t,
            updated_at: t,
        }
    }

    fn fields() -> IdeaFields {
        IdeaFields {
            title: "  Self-checkout kiosks  ".into(),
            summary: "Shorter lines".into(),
            details: Some("  ".into()),
            problem_opportunity: None,
            beneficiary: Some(" Patrons ".into()),
            category_id: 2,
            impact_org_unit: Uuid::nil(),
            goal_ids: vec![3, 1, 3],
        }
    }

    #[test]
    fn authors_edit_and_withdraw_only_while_submitted() {
        let me = Uuid::from_u128(1);
        let other = Uuid::from_u128(2);
        let submitted = idea(me, stage::SUBMITTED);
        let reviewing = idea(me, stage::FEASIBILITY_REVIEW);

        assert!(may_edit(&submitted, me, false));
        assert!(!may_edit(&reviewing, me, false));
        assert!(!may_edit(&submitted, other, false));
        assert!(may_edit(&reviewing, other, true), "directors edit any time");

        assert!(may_withdraw(&submitted, me));
        assert!(!may_withdraw(&reviewing, me));
        assert!(!may_withdraw(&submitted, other));
    }

    #[test]
    fn refusals_say_why() {
        let me = Uuid::from_u128(1);
        let other = Uuid::from_u128(2);
        let reviewing = idea(me, stage::FEASIBILITY_REVIEW);
        assert_eq!(
            require_edit(&reviewing, me, false).unwrap_err().code(),
            "IDEA_LOCKED"
        );
        assert_eq!(
            require_edit(&reviewing, other, false).unwrap_err().code(),
            "PERMISSION_DENIED"
        );
    }

    #[test]
    fn clean_trims_blanks_and_dedupes_goals() {
        let c = clean(&fields()).unwrap();
        assert_eq!(c.title, "Self-checkout kiosks");
        assert_eq!(c.details, None);
        assert_eq!(c.beneficiary.as_deref(), Some("Patrons"));
        assert_eq!(c.goal_ids, vec![1, 3]);
    }

    #[test]
    fn clean_refuses_too_many_goals_and_short_titles() {
        let mut f = fields();
        f.goal_ids = vec![1, 2, 3, 4, 5];
        assert!(clean(&f).unwrap_err().message().contains("at most 4 goals"));
        let mut f = fields();
        f.title = "ab".into();
        assert!(clean(&f).unwrap_err().message().contains("title"));
    }

    #[test]
    fn changed_fields_name_what_an_edit_changed() {
        let me = Uuid::from_u128(1);
        let old = idea(me, stage::SUBMITTED);
        let mut f = fields();
        f.title = old.title.clone();
        f.summary = old.summary.clone();
        f.category_id = old.category_id;
        f.beneficiary = None;
        f.goal_ids = vec![3, 1];
        let c = clean(&f).unwrap();
        assert_eq!(changed_fields(&old, &[3, 1], &c), Vec::<&str>::new());
        assert_eq!(changed_fields(&old, &[1], &c), vec!["goal_ids"]);
    }

    #[test]
    fn searching_defaults_to_relevance() {
        assert_eq!(effective_sort(None, false), IdeaSort::Newest);
        assert_eq!(effective_sort(None, true), IdeaSort::Relevance);
        assert_eq!(
            effective_sort(Some(IdeaSort::Relevance), false),
            IdeaSort::Newest
        );
        assert_eq!(
            effective_sort(Some(IdeaSort::Supported), true),
            IdeaSort::Supported
        );
        assert_eq!(search_text(Some("  ")), None);
        assert_eq!(search_text(Some(" kiosk ")), Some("kiosk"));
    }
}
