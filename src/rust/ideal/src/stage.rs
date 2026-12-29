//! The workflow stages, as the database and the API spell them
//! (`ideal.idea.stage`). The transition rules are `workflow.rs`.

pub const SUBMITTED: &str = "submitted";
pub const FEASIBILITY_REVIEW: &str = "feasibility_review";
pub const PANEL_REVIEW: &str = "panel_review";
pub const REVISIONS_REQUESTED: &str = "revisions_requested";
pub const SCOPING: &str = "scoping";
pub const IMPLEMENTATION: &str = "implementation";
pub const LAUNCHED: &str = "launched";
pub const CLOSED_CRITERIA: &str = "closed_criteria";
pub const CLOSED_NOT_FEASIBLE: &str = "closed_not_feasible";
pub const CLOSED_REFERRED_OUT: &str = "closed_referred_out";

/// Every stage, in workflow order (the closed ones last).
pub const ALL: &[&str] = &[
    SUBMITTED,
    FEASIBILITY_REVIEW,
    PANEL_REVIEW,
    REVISIONS_REQUESTED,
    SCOPING,
    IMPLEMENTATION,
    LAUNCHED,
    CLOSED_CRITERIA,
    CLOSED_NOT_FEASIBLE,
    CLOSED_REFERRED_OUT,
];

pub fn is_stage(s: &str) -> bool {
    ALL.contains(&s)
}

/// The stage's name for people, as the prototype wrote it. Server-side
/// text (notifications) uses it; the UI has its own translations.
pub fn label(s: &str) -> &str {
    match s {
        SUBMITTED => "Submitted",
        FEASIBILITY_REVIEW => "Feasibility Review",
        PANEL_REVIEW => "Panel Review",
        REVISIONS_REQUESTED => "Revisions Requested",
        SCOPING => "Scoping & Planning",
        IMPLEMENTATION => "Implementation",
        LAUNCHED => "Launched",
        CLOSED_CRITERIA => "Closed — Did Not Meet Criteria",
        CLOSED_NOT_FEASIBLE => "Closed — Not Feasible",
        CLOSED_REFERRED_OUT => "Closed — Referred Out",
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_stages_match_the_schema() {
        // The CHECK in src/sqitch/core/deploy/001_schema.sql.
        let schema = include_str!("../../../sqitch/core/deploy/001_schema.sql");
        for s in ALL {
            assert!(schema.contains(&format!("'{s}'")), "{s}");
        }
        assert!(!is_stage("approved"));
    }

    #[test]
    fn every_stage_has_a_label() {
        for s in ALL {
            assert_ne!(label(s), *s, "{s}");
        }
        assert_eq!(label("unknown"), "unknown");
    }
}
