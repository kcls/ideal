import { describe, expect, it } from "vitest"

import { appPath, safeRedirectTarget } from "./loader"

describe("safeRedirectTarget", () => {
  it("accepts app paths", () => {
    expect(safeRedirectTarget("/ideas/5?tab=history")).toBe(
      "/ideas/5?tab=history"
    )
  })

  it.each([
    null,
    "",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "ideas",
  ])("falls back to home for %j", (value) => {
    expect(safeRedirectTarget(value)).toBe("/")
  })
})

describe("appPath", () => {
  // Tests run with Vite's default base, "/".
  it("returns the pathname under the base", () => {
    expect(appPath(new URL("http://x/ideas/5?q=1"))).toBe("/ideas/5")
  })
})
