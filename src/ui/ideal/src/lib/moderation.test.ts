import { describe, expect, it } from "vitest"

import { REASONS } from "./moderation"

// The API's own list, read as text: it is outside the UI's tree, which is
// all the image build has (see auth/perms.test.ts).
const sources = import.meta.glob<string>(
  "../../../../rust/ideal/src/moderation.rs",
  { eager: true, query: "?raw", import: "default" }
)

describe("REASONS", () => {
  it("are the API's, in its order", () => {
    const found = Object.values(sources)
    expect(found).toHaveLength(1)
    const api = [...found[0].matchAll(/^\s+\("([a-z_]+)", "/gm)].map(
      (m) => m[1]
    )
    expect(api).toEqual([...REASONS])
  })
})
