import { describe, expect, it } from "vitest"

import { PERMS } from "./perms"

// A glob rather than an import: the registration is outside the UI's tree,
// which is all the image build has, and its typecheck covers this file too.
const scripts = import.meta.glob<string>(
  "../../../../sqitch/odo-registration/deploy/*.sql",
  { eager: true, query: "?raw", import: "default" }
)

/** The permission codes a deploy script installs: the first value of each
 * row of its authz.permission insert (see src/rust/ideal/src/registration.rs
 * for the shape the scripts keep). */
function installedPermissions(sql: string): string[] {
  const inserts = sql.matchAll(
    /INSERT INTO authz\.permission \(code, description\) VALUES\n([\s\S]*?)\nON CONFLICT/g
  )
  return [...inserts].flatMap(([, rows]) =>
    [...rows.matchAll(/^\s*\('([^']+)'/gm)].map(([, code]) => code)
  )
}

describe("PERMS", () => {
  it("names only permissions IdeaL's registration installs", () => {
    const installed = Object.values(scripts).flatMap(installedPermissions)
    expect(installed.length).toBeGreaterThan(0)
    for (const perm of Object.values(PERMS)) {
      expect(installed).toContain(perm)
    }
  })
})
