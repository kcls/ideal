import type { IdeaDetail, IdeaFields } from "@/api/ideal"

/**
 * The submit and edit form's values and checks. The checks mirror the
 * API's (src/rust/ideal/src/ideas.rs) so a mistake shows before a round
 * trip; the API stays the authority and its field errors land on the
 * same fields.
 */
export type IdeaFormValues = {
  title: string
  summary: string
  categoryId: number | null
  /** The area of impact: an org unit's uuid. */
  impact: string | null
  details: string
  problem: string
  beneficiary: string
  goalIds: number[]
}

export const EMPTY: IdeaFormValues = {
  title: "",
  summary: "",
  categoryId: null,
  impact: null,
  details: "",
  problem: "",
  beneficiary: "",
  goalIds: [],
}

/** The API's limits, in characters (and goals). */
export const LIMITS = {
  titleMin: 3,
  titleMax: 120,
  summaryMin: 3,
  summaryMax: 300,
  details: 8000,
  problem: 2000,
  beneficiary: 500,
  goals: 4,
} as const

/** The form's fields, in its order, named as the API names them. */
export const FIELDS = [
  "title",
  "category_id",
  "summary",
  "impact_org_unit",
  "details",
  "problem_opportunity",
  "beneficiary",
  "goal_ids",
] as const

export type FieldName = (typeof FIELDS)[number]

/** A field's problem, as a key under `form.errors` and its values. */
export type FieldProblem =
  | { key: "required" }
  | { key: "tooShort"; min: number }
  | { key: "tooLong"; max: number }
  | { key: "tooManyGoals"; max: number }
  /** The server's own words. */
  | { key: "server"; message: string }

export type FieldProblems = Partial<Record<FieldName, FieldProblem>>

/** Characters as people (and the API's `chars().count()`) count them. */
function length(text: string): number {
  return [...text.trim()].length
}

function text(
  value: string,
  min: number,
  max: number,
  required: boolean
): FieldProblem | undefined {
  const n = length(value)
  if (n === 0) return required ? { key: "required" } : undefined
  if (n < min) return { key: "tooShort", min }
  if (n > max) return { key: "tooLong", max }
  return undefined
}

export function validate(values: IdeaFormValues): FieldProblems {
  const problems: FieldProblems = {
    title: text(values.title, LIMITS.titleMin, LIMITS.titleMax, true),
    summary: text(values.summary, LIMITS.summaryMin, LIMITS.summaryMax, true),
    category_id: values.categoryId === null ? { key: "required" } : undefined,
    impact_org_unit: values.impact === null ? { key: "required" } : undefined,
    details: text(values.details, 0, LIMITS.details, false),
    problem_opportunity: text(values.problem, 0, LIMITS.problem, false),
    beneficiary: text(values.beneficiary, 0, LIMITS.beneficiary, false),
    goal_ids:
      values.goalIds.length > LIMITS.goals
        ? { key: "tooManyGoals", max: LIMITS.goals }
        : undefined,
  }
  return Object.fromEntries(
    Object.entries(problems).filter(([, p]) => p !== undefined)
  )
}

/** How many required fields are still empty: the form can't be submitted until none are. */
export function requiredLeft(values: IdeaFormValues): number {
  return [values.title.trim() === "", values.categoryId === null, values.summary.trim() === "", values.impact === null].filter(Boolean).length
}

/** The fields in the form's order that have a problem. */
export function problemFields(problems: FieldProblems): FieldName[] {
  return FIELDS.filter((f) => problems[f])
}

const optional = (value: string) => value.trim() || null

/** Call only once validate() has found nothing. */
export function toFields(values: IdeaFormValues): IdeaFields {
  if (values.categoryId === null || values.impact === null)
    throw new Error("toFields before validate")
  return {
    title: values.title.trim(),
    summary: values.summary.trim(),
    category_id: values.categoryId,
    impact_org_unit: values.impact,
    details: optional(values.details),
    problem_opportunity: optional(values.problem),
    beneficiary: optional(values.beneficiary),
    goal_ids: values.goalIds,
  }
}

export function fromIdea(idea: IdeaDetail): IdeaFormValues {
  return {
    title: idea.title,
    summary: idea.summary,
    categoryId: idea.category.id,
    impact: idea.impact.uuid,
    details: idea.details ?? "",
    problem: idea.problem_opportunity ?? "",
    beneficiary: idea.beneficiary ?? "",
    goalIds: idea.goals.map((g) => g.id),
  }
}

/** The form field an API error names, if it is one of the form's. */
export function formField(field: string | undefined): FieldName | null {
  return (FIELDS as readonly string[]).includes(field ?? "")
    ? (field as FieldName)
    : null
}
