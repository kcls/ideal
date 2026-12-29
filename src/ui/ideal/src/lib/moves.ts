import type { Move, Need, ReviewDetail } from "@/api/ideal"
import { isClosed, isStage, type Stage } from "@/lib/stages"

/**
 * The workspace's stage moves (`review/get`'s `moves`: the ones this
 * caller may make, workflow.rs) as the UI offers them. A move's needs are
 * either asked for in its dialog (a reason, a public reason, a pathway)
 * or must already be met (a routed department, a feasibility summary).
 */
export type MoveInput = "reason" | "public_reason" | "pathway"
export type MoveBlocker = "department" | "feasibility_summary"

const INPUTS: readonly Need[] = ["reason", "public_reason", "pathway"]

export function inputsOf(move: Move): MoveInput[] {
  return move.needs.filter((n): n is MoveInput => INPUTS.includes(n))
}

/** The needs the idea doesn't meet yet, so the move can't be made. */
export function blockersOf(move: Move, review: ReviewDetail): MoveBlocker[] {
  return move.needs.filter((n): n is MoveBlocker => {
    if (n === "department") return review.routings.length === 0
    if (n === "feasibility_summary") return review.feasibility == null
    return false
  })
}

/** The implementation pathways (workflow.rs PATHWAYS). */
export const PATHWAYS = [
  "pilot",
  "full",
  "research",
  "grant",
  "parking_lot",
] as const
export type Pathway = (typeof PATHWAYS)[number]

export const isPathway = (v: string | null | undefined): v is Pathway =>
  (PATHWAYS as readonly string[]).includes(v ?? "")

/** The panel's outcomes (workflow.rs outcome_stage). */
export const OUTCOMES = [
  "approved",
  "revisions_requested",
  "closed_criteria",
  "closed_not_feasible",
  "closed_referred_out",
] as const
export type Outcome = (typeof OUTCOMES)[number]

export const isOutcome = (v: string | null | undefined): v is Outcome =>
  (OUTCOMES as readonly string[]).includes(v ?? "")

export type MoveKey =
  | "assign"
  | "toPanel"
  | "backToFeasibility"
  | "toImplementation"
  | "launch"
  | "returnToIntake"
  | "reopen"
  | "closeCriteria"
  | "closeNotFeasible"
  | "closeReferredOut"
  | "other"

/** Its button's label key, `moves.<key>` in review.json. */
export function moveKey(from: Stage, to: string): MoveKey {
  if (to === "submitted")
    return from === "launched" || isClosed(from) ? "reopen" : "returnToIntake"
  if (to === "closed_criteria") return "closeCriteria"
  if (to === "closed_not_feasible") return "closeNotFeasible"
  if (to === "closed_referred_out") return "closeReferredOut"
  if (to === "feasibility_review")
    return from === "submitted" ? "assign" : "backToFeasibility"
  if (to === "panel_review") return "toPanel"
  if (to === "implementation") return "toImplementation"
  if (to === "launched") return "launch"
  return "other"
}

/** Moves that take an idea out of the main path: worth a second look. */
export function isSetback(move: Move): boolean {
  return (
    move.to_stage === "submitted" ||
    (isStage(move.to_stage) && isClosed(move.to_stage))
  )
}

/** Forward moves first, then returns and closes, in the API's order. */
export function ordered(moves: readonly Move[]): Move[] {
  return [...moves.filter((m) => !isSetback(m)), ...moves.filter(isSetback)]
}
