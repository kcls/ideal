import { describe, expect, it } from "vitest"

import { appLink } from "./notify"

describe("appLink", () => {
  it("follows app paths", () => {
    expect(appLink("/ideas/12")).toBe("/ideas/12")
    expect(appLink("/review/7")).toBe("/review/7")
  })

  it("leads nowhere else", () => {
    expect(appLink(null)).toBeNull()
    expect(appLink("https://example.org/ideas/12")).toBeNull()
    expect(appLink("//example.org")).toBeNull()
    expect(appLink("/\\example.org")).toBeNull()
    expect(appLink("javascript:alert(1)")).toBeNull()
  })
})
