/**
 * Why a moderator hides something (src/rust/ideal/src/moderation.rs,
 * TODO Q31). Labels are `moderation.reasons.<code>` in idea.json.
 */
export const REASONS = [
  "not_appropriate",
  "off_topic",
  "satirical",
  "targeting_individual",
  "foul_language",
  "confidential",
  "spam",
  "duplicate",
  "other",
] as const

export type Reason = (typeof REASONS)[number]

/** "Other" needs a note to say what. */
export const OTHER: Reason = "other"

export const NOTE_MAX = 2000

export function isReason(value: string): value is Reason {
  return (REASONS as readonly string[]).includes(value)
}
