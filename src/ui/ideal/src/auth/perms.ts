/**
 * The IdeaL permissions the UI gates on, as the API names them
 * (src/rust/ideal/src/perms.rs; docs/permissions.md maps each endpoint to
 * one). The API is the authority: the UI only hides what a user could not
 * do anyway.
 */
export const PERMS = {
  ACCESS: "ideal.access",
  IDEA_WRITE: "ideal.idea.write",
  REVIEW_ACCESS: "ideal.review.access",
  REVIEW_MANAGE: "ideal.review.manage",
  MODERATE: "ideal.moderate",
  REFERENCE_ADMIN: "ideal.reference.admin",
  SETTINGS_ADMIN: "ideal.settings.admin",
} as const

export type PermCode = (typeof PERMS)[keyof typeof PERMS]
