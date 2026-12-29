//! Stage changes: the transition table (TODO Q4) and the panel's
//! decisions.
//!
//! ```text
//! submitted ─(director; needs a department)──────────▶ feasibility_review
//! feasibility_review ─(reviewer or director; needs the summary)─▶ panel_review
//! panel_review ─(panel decision, director)─▶ scoping | revisions_requested | closed_*
//! revisions_requested ─(director)─▶ feasibility_review | panel_review (needs the summary)
//! scoping ─(director; needs a pathway)─────────────────▶ implementation
//! implementation ─(director)───────────────────────────▶ launched
//! any open stage ─(director; a reason, public)─────────▶ closed_*
//! any open stage but submitted ─(director; a reason)───▶ submitted ("return to intake")
//! launched | closed_* ─(director; a reason)───────────▶ submitted ("reopen", TODO Q24)
//! ```
//!
//! Entering feasibility review sets its due date, from today in the
//! organisation's time zone (TODO Q15). Returning to intake, and reopening
//! a launched or closed idea, clear the routing, the responsible manager
//! and the due date. Every change clears the expected next-step date and writes the
//! history; a public note goes on the idea's timeline.

use std::sync::Arc;

use axum::Json;
use axum::extract::State;
use chrono::{DateTime, NaiveDate, Utc};
use odo_client::error::{ApiResult, LocalError, LocalResult};
use sea_orm::{
    ActiveModelTrait, ActiveValue::Set, ColumnTrait, ConnectionTrait, EntityTrait, PaginatorTrait,
    QueryFilter, TransactionTrait,
};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use uuid::Uuid;

use crate::caller::{self, Caller};
use crate::departments::{self, ReviewRole};
use crate::entity::{feasibility_summary, idea, idea_routing, panel_decision, status_note};
use crate::stage::*;
use crate::time::utc;
use crate::{AppState, clock, events, form, ideas, notify, perms, settings};

pub const NOTE_MAX: usize = 2000;
pub const RATIONALE_MAX: usize = 4000;

pub const CLOSED: &[&str] = &[CLOSED_CRITERIA, CLOSED_NOT_FEASIBLE, CLOSED_REFERRED_OUT];

pub const PATHWAYS: &[&str] = &["pilot", "full", "research", "grant", "parking_lot"];

pub fn is_open(stage: &str) -> bool {
    stage != LAUNCHED && !CLOSED.contains(&stage)
}

/// Who may make a move.
#[derive(Serialize, ToSchema, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Who {
    /// `ideal.review.manage`.
    Director,
    /// A member of a routed department, or a director.
    Reviewer,
}

/// What a move needs, beyond who makes it.
#[derive(Serialize, ToSchema, Clone, Copy, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Need {
    /// At least one department routed.
    Department,
    /// A feasibility & cost summary.
    FeasibilitySummary,
    /// `implementation_path`.
    Pathway,
    /// `note`: the internal reason.
    Reason,
    /// `public_note`: the reason, on the idea's timeline.
    PublicReason,
}

#[derive(Serialize, ToSchema, Clone, Debug, PartialEq, Eq)]
pub struct Move {
    pub to_stage: &'static str,
    pub who: Who,
    pub needs: Vec<Need>,
}

fn mv(to_stage: &'static str, who: Who, needs: &[Need]) -> Move {
    Move {
        to_stage,
        who,
        needs: needs.to_vec(),
    }
}

/// Every move `review/transition` makes from `stage`. (Panel Review
/// leaves by a panel decision, `review/panel-decision`.)
pub fn moves(stage: &str) -> Vec<Move> {
    use Need::*;
    use Who::*;
    let mut out = match stage {
        SUBMITTED => vec![mv(FEASIBILITY_REVIEW, Director, &[Department])],
        FEASIBILITY_REVIEW => vec![mv(PANEL_REVIEW, Reviewer, &[FeasibilitySummary])],
        REVISIONS_REQUESTED => vec![
            mv(FEASIBILITY_REVIEW, Director, &[Department]),
            mv(PANEL_REVIEW, Director, &[FeasibilitySummary]),
        ],
        SCOPING => vec![mv(IMPLEMENTATION, Director, &[Pathway])],
        IMPLEMENTATION => vec![mv(LAUNCHED, Director, &[])],
        _ => vec![],
    };
    if is_open(stage) {
        if stage != SUBMITTED {
            out.push(mv(SUBMITTED, Director, &[Reason]));
        }
        for closed in CLOSED {
            out.push(mv(closed, Director, &[PublicReason]));
        }
    } else {
        out.push(mv(SUBMITTED, Director, &[Reason]));
    }
    out
}

/// The moves `role` may make from `stage` (the needs aside).
pub fn moves_for(stage: &str, role: ReviewRole) -> Vec<Move> {
    moves(stage)
        .into_iter()
        .filter(|m| match m.who {
            Who::Director => role.director,
            Who::Reviewer => role.in_workspace(),
        })
        .collect()
}

/// The stage a panel outcome moves an idea to.
pub fn outcome_stage(outcome: &str) -> Option<&'static str> {
    match outcome {
        "approved" => Some(SCOPING),
        "revisions_requested" => Some(REVISIONS_REQUESTED),
        "closed_criteria" => Some(CLOSED_CRITERIA),
        "closed_not_feasible" => Some(CLOSED_NOT_FEASIBLE),
        "closed_referred_out" => Some(CLOSED_REFERRED_OUT),
        _ => None,
    }
}

/// A panel outcome's name for people (notifications).
pub fn outcome_label(outcome: &str) -> &str {
    match outcome {
        "approved" => "Approved",
        "revisions_requested" => "Revisions Requested",
        "closed_criteria" => "Did Not Meet Criteria",
        "closed_not_feasible" => "Not Feasible",
        "closed_referred_out" => "Referred Out",
        other => other,
    }
}

/// Refuse a write against an idea that changed since the caller read it.
pub fn require_unchanged(i: &idea::Model, read: DateTime<Utc>) -> LocalResult<()> {
    if utc(i.updated_at) == read {
        Ok(())
    } else {
        Err(LocalError::conflict(
            "IDEA_CHANGED",
            None,
            "This idea was changed by someone else. Reload it and try again.",
        ))
    }
}

/// Load an idea for a review write: visible, locked, unchanged since read,
/// and the caller's role in its review.
pub async fn load_for_review(
    state: &AppState,
    db: &impl ConnectionTrait,
    caller: Uuid,
    id: i32,
    read: DateTime<Utc>,
) -> LocalResult<(idea::Model, ReviewRole)> {
    let sees_hidden = caller::has_perm(state, perms::MODERATE).await?;
    let i = ideas::find_visible_for_update(db, id, sees_hidden).await?;
    let role = departments::require_workspace(state, caller, id).await?;
    require_unchanged(&i, read)?;
    Ok((i, role))
}

/// Move `i` to `to`, with the effects every stage change has, and record
/// it. `kind` is the history's event kind.
#[allow(clippy::too_many_arguments)]
async fn change_stage(
    state: &AppState,
    db: &impl ConnectionTrait,
    i: idea::Model,
    to: &str,
    actor: Uuid,
    kind: &str,
    note: Option<String>,
    public_note: Option<String>,
    pathway: Option<String>,
) -> LocalResult<()> {
    let (id, from) = (i.id, i.stage.clone());
    let mut row: idea::ActiveModel = i.into();
    row.stage = Set(to.to_string());
    row.stage_entered_at = Set(Utc::now().into());
    row.next_step_on = Set(None);
    if to == FEASIBILITY_REVIEW {
        let s = settings::load(db).await?;
        let today = clock::today(state).await?;
        row.feasibility_due_on = Set(Some(clock::add_days(today, s.feasibility_sla_days)));
    }
    if to == SUBMITTED {
        idea_routing::Entity::delete_many()
            .filter(idea_routing::Column::IdeaId.eq(id))
            .exec(db)
            .await?;
        row.responsible_manager_uuid = Set(None);
        row.feasibility_due_on = Set(None);
    }
    if let Some(p) = &pathway {
        row.implementation_path = Set(Some(p.clone()));
    }
    row.update(db).await?;

    events::record_change(db, id, kind, Some(actor), Some(&from), Some(to), note).await?;
    if let Some(p) = pathway {
        events::record(
            db,
            id,
            events::PATHWAY_SET,
            Some(actor),
            Some(serde_json::json!({ "implementation_path": p })),
        )
        .await?;
    }
    if let Some(body) = public_note {
        add_status_note(db, id, to, &body, actor).await?;
    }
    Ok(())
}

/// A public note on the idea's timeline, at `stage`.
pub async fn add_status_note(
    db: &impl ConnectionTrait,
    idea_id: i32,
    stage: &str,
    body: &str,
    author: Uuid,
) -> LocalResult<status_note::Model> {
    let note = status_note::ActiveModel {
        idea_id: Set(idea_id),
        stage: Set(stage.to_string()),
        body: Set(body.to_string()),
        author_uuid: Set(author),
        ..Default::default()
    }
    .insert(db)
    .await?;
    events::record(
        db,
        idea_id,
        events::NOTE_ADDED,
        Some(author),
        Some(serde_json::json!({ "note_id": note.id })),
    )
    .await?;
    Ok(note)
}

#[derive(Deserialize, ToSchema)]
pub struct TransitionRequest {
    pub id: i32,
    /// The idea's `updated_at` as the caller read it.
    pub updated_at: DateTime<Utc>,
    pub to_stage: String,
    /// The internal reason, for the history (required to return an idea
    /// to intake or reopen it).
    #[serde(default)]
    pub note: Option<String>,
    /// A note for the idea's public timeline (required to close it).
    #[serde(default)]
    pub public_note: Option<String>,
    /// Required to move to implementation: pilot, full, research, grant
    /// or parking_lot.
    #[serde(default)]
    pub implementation_path: Option<String>,
}

#[derive(Serialize, ToSchema)]
pub struct StageChanged {
    pub stage: String,
    pub updated_at: DateTime<Utc>,
    /// Set on entering feasibility review.
    pub feasibility_due_on: Option<NaiveDate>,
}

async fn stage_changed(db: &impl ConnectionTrait, id: i32) -> LocalResult<StageChanged> {
    let i = ideas::find_visible(db, id, true).await?;
    Ok(StageChanged {
        stage: i.stage,
        updated_at: utc(i.updated_at),
        feasibility_due_on: i.feasibility_due_on,
    })
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/transition",
    request_body = TransitionRequest,
    responses(
        (status = 200, body = StageChanged, description = "The idea's new stage"),
        (status = 409, description = "TRANSITION_NOT_ALLOWED, TRANSITION_NOT_READY (a need is missing), or IDEA_CHANGED"),
    ),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn transition(
    State(state): State<Arc<AppState>>,
    Json(req): Json<TransitionRequest>,
) -> ApiResult<Json<StageChanged>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_ACCESS).await?;
    let note = form::optional(req.note.as_deref(), "note", NOTE_MAX)?;
    let public_note = form::optional(req.public_note.as_deref(), "public_note", NOTE_MAX)?;
    let pathway = form::optional(
        req.implementation_path.as_deref(),
        "implementation_path",
        20,
    )?;
    if let Some(p) = &pathway
        && !PATHWAYS.contains(&p.as_str())
    {
        return Err(LocalError::invalid_input(format!(
            "implementation_path must be one of {}",
            PATHWAYS.join(", ")
        ))
        .into());
    }

    let txn = state.db.begin().await?;
    let (i, role) = load_for_review(&state, &txn, uuid, req.id, req.updated_at).await?;

    let Some(m) = moves(&i.stage)
        .into_iter()
        .find(|m| m.to_stage == req.to_stage)
    else {
        let allowed: Vec<&str> = moves(&i.stage).iter().map(|m| m.to_stage).collect();
        return Err(LocalError::conflict(
            "TRANSITION_NOT_ALLOWED",
            Some("to_stage"),
            format!(
                "An idea in {} can move to: {}.",
                i.stage,
                allowed.join(", ")
            ),
        )
        .into());
    };
    if !moves_for(&i.stage, role).contains(&m) {
        return Err(LocalError::permission_denied(perms::REVIEW_MANAGE, None).into());
    }
    for need in &m.needs {
        let missing = match need {
            Need::Department => departments::routings(&txn, i.id).await?.is_empty(),
            Need::FeasibilitySummary => {
                feasibility_summary::Entity::find_by_id(i.id)
                    .count(&txn)
                    .await?
                    == 0
            }
            Need::Pathway => pathway.is_none(),
            Need::Reason => note.is_none(),
            Need::PublicReason => public_note.is_none(),
        };
        if missing {
            return Err(LocalError::conflict(
                "TRANSITION_NOT_READY",
                None,
                match need {
                    Need::Department => "Route the idea to a department first.",
                    Need::FeasibilitySummary => "Write the feasibility & cost summary first.",
                    Need::Pathway => "Choose an implementation_path.",
                    Need::Reason => "Give a reason (note).",
                    Need::PublicReason => "Give a reason for the idea's timeline (public_note).",
                },
            )
            .into());
        }
    }

    let kind = if m.to_stage == SUBMITTED {
        events::RETURNED_TO_INTAKE
    } else {
        events::STAGE_CHANGED
    };
    let pathway = (m.to_stage == IMPLEMENTATION).then_some(pathway).flatten();
    let event = notify::Event::Stage {
        to: m.to_stage.to_string(),
        public_note: public_note.clone(),
    };
    change_stage(
        &state,
        &txn,
        i,
        m.to_stage,
        uuid,
        kind,
        note,
        public_note,
        pathway,
    )
    .await?;
    let out = stage_changed(&txn, req.id).await?;
    txn.commit().await?;
    notify::send(&state, req.id, uuid, event);
    Ok(Json(out))
}

/// The panel's criteria scores, 1-5 each.
#[derive(Deserialize, Serialize, ToSchema, Clone, Debug, Default, PartialEq, Eq)]
pub struct Scores {
    #[serde(default)]
    pub impact: Option<i16>,
    #[serde(default)]
    pub cost: Option<i16>,
    #[serde(default)]
    pub risk: Option<i16>,
    #[serde(default)]
    pub equity: Option<i16>,
    #[serde(default)]
    pub scalability: Option<i16>,
    #[serde(default)]
    pub alignment: Option<i16>,
}

impl Scores {
    fn validate(&self) -> LocalResult<()> {
        for (name, v) in [
            ("impact", self.impact),
            ("cost", self.cost),
            ("risk", self.risk),
            ("equity", self.equity),
            ("scalability", self.scalability),
            ("alignment", self.alignment),
        ] {
            if let Some(v) = v
                && !(1..=5).contains(&v)
            {
                return Err(LocalError::invalid_input(format!(
                    "scores.{name} must be between 1 and 5"
                )));
            }
        }
        Ok(())
    }
}

#[derive(Deserialize, ToSchema)]
pub struct PanelDecisionRequest {
    pub id: i32,
    pub updated_at: DateTime<Utc>,
    /// approved, revisions_requested, closed_criteria,
    /// closed_not_feasible or closed_referred_out.
    pub outcome: String,
    /// Why; public, on the idea's timeline.
    pub rationale: String,
    #[serde(default)]
    pub scores: Scores,
    /// The panel meeting's date.
    #[serde(default)]
    pub meeting_on: Option<NaiveDate>,
}

#[utoipa::path(
    post,
    path = "/api/v1/ideal/review/panel-decision",
    request_body = PanelDecisionRequest,
    responses(
        (status = 200, body = StageChanged, description = "The decision is recorded and the idea moves on"),
        (status = 409, description = "TRANSITION_NOT_ALLOWED: not in panel review; IDEA_CHANGED"),
    ),
    security(("bearer" = [])),
    tag = "review"
)]
pub async fn panel_decision(
    State(state): State<Arc<AppState>>,
    Json(req): Json<PanelDecisionRequest>,
) -> ApiResult<Json<StageChanged>> {
    let Caller { uuid } = caller::authorize(&state, perms::REVIEW_MANAGE).await?;
    let to = outcome_stage(&req.outcome).ok_or_else(|| {
        LocalError::invalid_input(
            "outcome must be approved, revisions_requested, closed_criteria, closed_not_feasible or closed_referred_out",
        )
    })?;
    let rationale = form::required(&req.rationale, "rationale", 1, RATIONALE_MAX)?;
    req.scores.validate()?;

    let txn = state.db.begin().await?;
    let (i, _) = load_for_review(&state, &txn, uuid, req.id, req.updated_at).await?;
    if i.stage != PANEL_REVIEW {
        return Err(LocalError::conflict(
            "TRANSITION_NOT_ALLOWED",
            None,
            "Only an idea in panel review can be decided.",
        )
        .into());
    }

    let event = notify::Event::Decision {
        outcome: req.outcome.clone(),
        rationale: rationale.clone(),
    };
    let s = &req.scores;
    let decision = panel_decision::ActiveModel {
        idea_id: Set(i.id),
        outcome: Set(req.outcome.clone()),
        rationale: Set(rationale),
        score_impact: Set(s.impact),
        score_cost: Set(s.cost),
        score_risk: Set(s.risk),
        score_equity: Set(s.equity),
        score_scalability: Set(s.scalability),
        score_alignment: Set(s.alignment),
        meeting_on: Set(req.meeting_on),
        decided_by: Set(uuid),
        ..Default::default()
    }
    .insert(&txn)
    .await?;
    events::record(
        &txn,
        i.id,
        events::PANEL_DECIDED,
        Some(uuid),
        Some(serde_json::json!({ "decision_id": decision.id, "outcome": req.outcome })),
    )
    .await?;
    change_stage(
        &state,
        &txn,
        i,
        to,
        uuid,
        events::STAGE_CHANGED,
        None,
        None,
        None,
    )
    .await?;
    let out = stage_changed(&txn, req.id).await?;
    txn.commit().await?;
    notify::send(&state, req.id, uuid, event);
    Ok(Json(out))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn role(director: bool, routed_member: bool) -> ReviewRole {
        ReviewRole {
            director,
            routed_member,
        }
    }

    fn targets(stage: &str, r: ReviewRole) -> Vec<&'static str> {
        moves_for(stage, r).iter().map(|m| m.to_stage).collect()
    }

    #[test]
    fn the_happy_path() {
        let d = role(true, false);
        assert_eq!(targets(SUBMITTED, d)[0], FEASIBILITY_REVIEW);
        assert_eq!(targets(FEASIBILITY_REVIEW, d)[0], PANEL_REVIEW);
        assert_eq!(targets(SCOPING, d)[0], IMPLEMENTATION);
        assert_eq!(targets(IMPLEMENTATION, d)[0], LAUNCHED);
        assert_eq!(
            &targets(REVISIONS_REQUESTED, d)[..2],
            &[FEASIBILITY_REVIEW, PANEL_REVIEW]
        );
    }

    #[test]
    fn panel_review_leaves_only_by_a_decision_or_a_director() {
        let ts = targets(PANEL_REVIEW, role(true, false));
        assert!(!ts.contains(&SCOPING));
        assert!(ts.contains(&SUBMITTED) && ts.contains(&CLOSED_CRITERIA));
        assert_eq!(outcome_stage("approved"), Some(SCOPING));
        assert_eq!(
            outcome_stage("revisions_requested"),
            Some(REVISIONS_REQUESTED)
        );
        assert_eq!(
            outcome_stage("closed_referred_out"),
            Some(CLOSED_REFERRED_OUT)
        );
        assert_eq!(outcome_stage("launched"), None);
    }

    #[test]
    fn reviewers_only_send_to_the_panel() {
        let r = role(false, true);
        assert_eq!(targets(FEASIBILITY_REVIEW, r), vec![PANEL_REVIEW]);
        assert!(targets(SUBMITTED, r).is_empty());
        assert!(targets(SCOPING, r).is_empty());
        assert!(targets(FEASIBILITY_REVIEW, role(false, false)).is_empty());
    }

    #[test]
    fn final_stages_only_reopen() {
        for s in [
            LAUNCHED,
            CLOSED_CRITERIA,
            CLOSED_NOT_FEASIBLE,
            CLOSED_REFERRED_OUT,
        ] {
            assert_eq!(
                moves(s),
                vec![mv(SUBMITTED, Who::Director, &[Need::Reason])],
                "{s}"
            );
            assert!(targets(s, role(false, true)).is_empty(), "{s}");
        }
    }

    #[test]
    fn every_stage_has_a_way_out() {
        for s in ALL {
            assert!(!moves(s).is_empty(), "{s}");
        }
    }

    #[test]
    fn every_open_stage_closes_and_all_but_intake_return() {
        for s in [
            SUBMITTED,
            FEASIBILITY_REVIEW,
            PANEL_REVIEW,
            REVISIONS_REQUESTED,
            SCOPING,
            IMPLEMENTATION,
        ] {
            let ts: Vec<_> = moves(s).iter().map(|m| m.to_stage).collect();
            for c in CLOSED {
                assert!(ts.contains(c), "{s} -> {c}");
            }
            assert_eq!(ts.contains(&SUBMITTED), s != SUBMITTED, "{s}");
        }
    }

    #[test]
    fn moves_name_what_they_need() {
        let close = moves(SUBMITTED)
            .into_iter()
            .find(|m| m.to_stage == CLOSED_CRITERIA)
            .unwrap();
        assert_eq!(close.needs, vec![Need::PublicReason]);
        let back = moves(SCOPING)
            .into_iter()
            .find(|m| m.to_stage == SUBMITTED)
            .unwrap();
        assert_eq!(back.needs, vec![Need::Reason]);
        assert_eq!(moves(SCOPING)[0].needs, vec![Need::Pathway]);
    }

    #[test]
    fn scores_are_one_to_five() {
        assert!(Scores::default().validate().is_ok());
        assert!(
            Scores {
                risk: Some(5),
                ..Default::default()
            }
            .validate()
            .is_ok()
        );
        let err = Scores {
            equity: Some(0),
            ..Default::default()
        }
        .validate()
        .unwrap_err();
        assert!(err.message().contains("scores.equity"));
    }

    #[test]
    fn the_outcomes_and_pathways_match_the_schema() {
        let schema = include_str!("../../../sqitch/core/deploy/001_schema.sql");
        for o in [
            "approved",
            "revisions_requested",
            "closed_criteria",
            "closed_not_feasible",
            "closed_referred_out",
        ] {
            assert!(schema.contains(&format!("'{o}'")), "{o}");
        }
        for p in PATHWAYS {
            assert!(schema.contains(&format!("'{p}'")), "{p}");
        }
    }
}
