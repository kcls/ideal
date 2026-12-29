import { describe, expect, it } from "vitest"
import { ACCEPT, ACCEPTED_LIST, formatSize, isImage } from "./files"

describe("files", () => {
  it("offers odo-asset's extensions", () => {
    expect(ACCEPT.split(",")).toContain(".docx")
    expect(ACCEPTED_LIST).toMatch(/^jpg, jpeg, /)
  })

  it("tells images apart", () => {
    expect(isImage("image/png")).toBe(true)
    expect(isImage("application/pdf")).toBe(false)
  })

  it("sizes files briefly", () => {
    expect(formatSize(512, "en")).toBe("512 bytes")
    expect(formatSize(2048, "en")).toBe("2 kB")
    expect(formatSize(5 * 1024 * 1024 + 300_000, "en")).toBe("5.3 MB")
  })
})
