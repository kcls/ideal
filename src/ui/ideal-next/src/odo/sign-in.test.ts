import { describe, expect, it } from "vitest"
import { appPath, parseReason, safeReturnTo, signInPath } from "./sign-in"

describe("safeReturnTo", () => {
  it("keeps same-app paths with their query and hash", () => {
    expect(safeReturnTo("/settings/display")).toBe("/settings/display")
    expect(safeReturnTo("/items?q=bread&page=2#top")).toBe("/items?q=bread&page=2#top")
  })

  it.each([
    ["missing", null],
    ["empty", ""],
    ["relative", "settings"],
    ["absolute URL", "https://evil.example/"],
    ["protocol-relative", "//evil.example/"],
    ["backslash, which browsers read as //", "/\\evil.example/"],
    ["javascript: URL", "javascript:alert(1)"],
    ["the sign-in page itself", "/sign-in?returnTo=%2F"],
  ])("falls back to the dashboard for a %s target", (_, v) => {
    expect(safeReturnTo(v)).toBe("/")
  })
})

describe("parseReason", () => {
  it("accepts known reasons only", () => {
    expect(parseReason("expired")).toBe("expired")
    expect(parseReason("other")).toBeNull()
    expect(parseReason(null)).toBeNull()
  })
})

describe("signInPath", () => {
  it("leaves out the defaults", () => {
    expect(signInPath()).toBe("/sign-in")
    expect(signInPath({ returnTo: "/" })).toBe("/sign-in")
  })

  it("encodes where to return and why", () => {
    expect(signInPath({ returnTo: "/items?q=a&b=c", reason: "expired" })).toBe("/sign-in?returnTo=%2Fitems%3Fq%3Da%26b%3Dc&reason=expired")
  })

  it("drops an unsafe return target", () => {
    expect(signInPath({ returnTo: "//evil.example/" })).toBe("/sign-in")
  })
})

describe("appPath", () => {
  const url = (s: string) => new URL(s, "https://staff.example")

  it("strips the base path", () => {
    expect(appPath(url("/ui-shell/settings/display?x=1#h"), "/ui-shell/")).toBe("/settings/display?x=1#h")
    expect(appPath(url("/ui-shell/"), "/ui-shell/")).toBe("/")
    expect(appPath(url("/ui-shell"), "/ui-shell/")).toBe("/")
  })

  it("strips only a whole leading segment", () => {
    expect(appPath(url("/ui-shellfish/x"), "/ui-shell/")).toBe("/ui-shellfish/x")
  })

  it("keeps the path at a host-root base", () => {
    expect(appPath(url("/settings?x=1"), "/")).toBe("/settings?x=1")
  })
})
