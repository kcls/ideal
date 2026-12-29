import { describe, expect, it } from "vitest"

import { initials } from "./people"

describe("initials", () => {
  it("takes the first two words' first letters", () => {
    expect(initials("E2E IdeaL Staff")).toBe("EI")
    expect(initials("  ada  ")).toBe("A")
    expect(initials("")).toBe("")
  })
})
