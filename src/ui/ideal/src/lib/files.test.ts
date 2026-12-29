import { describe, expect, it } from "vitest"

import { ACCEPT, fileCategory, formatSize } from "./files"

describe("files", () => {
  it("files names by odo-asset's extensions, ignoring case", () => {
    expect(fileCategory("Floor plan.PNG")).toBe("photo")
    expect(fileCategory("budget.pdf")).toBe("document")
    expect(fileCategory("walkthrough.webm")).toBe("video")
  })

  it("refuses what odo-asset refuses", () => {
    expect(fileCategory("budget.xlsx")).toBeNull()
    expect(fileCategory("README")).toBeNull()
    expect(fileCategory("archive.pdf.exe")).toBeNull()
  })

  it("accepts every listed extension in the picker", () => {
    expect(ACCEPT.split(",")).toContain(".docx")
  })

  it("sizes files briefly", () => {
    expect(formatSize(512, "en")).toBe("512 bytes")
    expect(formatSize(2048, "en")).toBe("2 kB")
    expect(formatSize(5 * 1024 * 1024 + 300_000, "en")).toBe("5.3 MB")
  })
})
