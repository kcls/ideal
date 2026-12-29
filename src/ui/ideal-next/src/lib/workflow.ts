/** The implementation pathways (workflow.rs PATHWAYS), as the idea page names them. */
export const PATHWAYS = ["pilot", "full", "research", "grant", "parking_lot"] as const
export type Pathway = (typeof PATHWAYS)[number]

export const isPathway = (v: string | null | undefined): v is Pathway => (PATHWAYS as readonly string[]).includes(v ?? "")

/** The panel's outcomes (workflow.rs outcome_stage), as the public timeline names them. */
export const OUTCOMES = ["approved", "revisions_requested", "closed_criteria", "closed_not_feasible", "closed_referred_out"] as const
export type Outcome = (typeof OUTCOMES)[number]

export const isOutcome = (v: string | null | undefined): v is Outcome => (OUTCOMES as readonly string[]).includes(v ?? "")
