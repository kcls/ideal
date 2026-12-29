/**
 * The IdeaL permissions the UI asks about, as the API names them
 * (src/rust/ideal/src/perms.rs; docs/permissions.md maps each endpoint to one). The API
 * checks each at the root org unit, so the UI asks there too: `requirePerm(PERMS.X,
 * "root")`, `usePerm(PERMS.X, "root")`. It only hides what the API would refuse anyway.
 */
export const PERMS = {
  ACCESS: "ideal.access",
  IDEA_WRITE: "ideal.idea.write",
} as const
