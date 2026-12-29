import { describe, expect, it } from "vitest"

import { webUrl } from "./urls"

describe("webUrl", () => {
  it("takes http and https addresses", () => {
    expect(webUrl(" https://example.org/plan ")).toBe(
      "https://example.org/plan"
    )
    expect(webUrl("http://example.org")).toBe("http://example.org/")
  })

  it("refuses anything that could run or embed", () => {
    expect(webUrl("javascript:alert(1)")).toBeNull()
    expect(webUrl("JAVASCRIPT:alert(1)")).toBeNull()
    expect(webUrl("data:text/html,hi")).toBeNull()
    expect(webUrl("example.org")).toBeNull()
    expect(webUrl(null)).toBeNull()
  })
})
