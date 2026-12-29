/**
 * The workflow stages as the API spells them (src/rust/ideal/src/stage.rs),
 * with what the UI draws for each. Labels are `stages.<stage>` in
 * common.json.
 */
export const STAGES = [
  "submitted",
  "feasibility_review",
  "panel_review",
  "revisions_requested",
  "scoping",
  "implementation",
  "launched",
  "closed_criteria",
  "closed_not_feasible",
  "closed_referred_out",
] as const

export type Stage = (typeof STAGES)[number]

export function isStage(value: string | null | undefined): value is Stage {
  return (STAGES as readonly string[]).includes(value ?? "")
}

/** The path the stepper draws; revisions and the closed stages are off it. */
export const MAIN_PATH: readonly Stage[] = [
  "submitted",
  "feasibility_review",
  "panel_review",
  "scoping",
  "implementation",
  "launched",
]

export function isClosed(stage: Stage): boolean {
  return stage.startsWith("closed_")
}

/**
 * The stage's step on the main path, from 1; revisions sits at the panel's
 * step, as the prototype drew it. Null for a closed idea.
 */
export function stepOf(stage: Stage): number | null {
  if (isClosed(stage)) return null
  if (stage === "revisions_requested")
    return MAIN_PATH.indexOf("panel_review") + 1
  return MAIN_PATH.indexOf(stage) + 1
}

/**
 * The prototype's stage colours, one mapping for everywhere (it had three;
 * docs/prototype-reference/ui.md §4.3 suggests the stylesheet's).
 */
export type StageTone =
  "new" | "review" | "planned" | "scoping" | "progress" | "done" | "stop"

export function toneOf(stage: Stage): StageTone {
  switch (stage) {
    case "submitted":
      return "new"
    case "feasibility_review":
    case "revisions_requested":
      return "review"
    case "panel_review":
      return "planned"
    case "scoping":
      return "scoping"
    case "implementation":
      return "progress"
    case "launched":
      return "done"
    default:
      return "stop"
  }
}

/** Whole class names, so Tailwind sees them: the dot or fill, then text. */
export const TONE_CLASSES: Record<StageTone, { fill: string; text: string }> = {
  new: { fill: "bg-stage-new", text: "text-stage-new-text" },
  review: { fill: "bg-stage-review", text: "text-stage-review-text" },
  planned: { fill: "bg-stage-planned", text: "text-stage-planned-text" },
  scoping: { fill: "bg-stage-scoping", text: "text-stage-scoping-text" },
  progress: { fill: "bg-stage-progress", text: "text-stage-progress-text" },
  done: { fill: "bg-stage-done", text: "text-stage-done-text" },
  stop: { fill: "bg-stage-stop", text: "text-stage-stop-text" },
}
