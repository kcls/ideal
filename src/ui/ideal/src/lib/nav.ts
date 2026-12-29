import { PERMS, type PermCode } from "@/auth/perms"

/**
 * The top bar's pages, as pills. Each part of stage 8 adds its own; an
 * entry with `perm` shows only to those who hold it.
 */
export type NavItem = {
  /** Its label is `nav.<id>` in common.json. */
  id: "home" | "myIdeas"
  path: string
  /** Current only on the path itself, not below it. */
  end?: boolean
  perm?: PermCode
}

export const NAV: NavItem[] = [
  { id: "home", path: "/", end: true },
  { id: "myIdeas", path: "/my-ideas" },
]

/**
 * The prototype's "Manage" menu (TODO Q35): the review and admin pages,
 * each for those who hold its permission. The menu shows only with an
 * entry in it.
 */
export type ManageItem = {
  /** Its label is `nav.manage.<id>` in common.json. */
  id: "review" | "admin"
  path: string
  /** Shown to those holding any of these. */
  anyPerm: PermCode[]
}

export const MANAGE: ManageItem[] = [
  { id: "review", path: "/review", anyPerm: [PERMS.REVIEW_ACCESS] },
  // Its tabs' permissions (routes/admin.tsx).
  {
    id: "admin",
    path: "/admin",
    anyPerm: [PERMS.REFERENCE_ADMIN, PERMS.SETTINGS_ADMIN],
  },
]
