import { afterEach, describe, expect, it, vi } from "vitest"
import { ACCEPTED_EXTENSIONS, fileCategory, odoAsset, retrievalPath, UnsupportedFileError } from "./odo-asset"
import { odoAuth } from "./odo-auth"

describe("fileCategory", () => {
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

  it("lists every extension for a file input", () => {
    expect(ACCEPTED_EXTENSIONS).toContain(".docx")
    expect(ACCEPTED_EXTENSIONS).toHaveLength(18)
  })
})

describe("retrievalPath", () => {
  it("encodes each segment", () => {
    expect(retrievalPath("ideal/ideas/a b#1.pdf")).toBe("/api/v1/odo/asset/files/ideal/ideas/a%20b%231.pdf")
    expect(retrievalPath("/ideal/x.png")).toBe("/api/v1/odo/asset/files/ideal/x.png")
  })
})

describe("odoAsset", () => {
  afterEach(() => vi.restoreAllMocks())

  it("uploads with the category and entity type", async () => {
    const authFetch = vi.spyOn(odoAuth, "authFetch").mockResolvedValue(new Response('{"uuid":"u1"}'))
    await expect(odoAsset.upload(new File(["x"], "plan.PDF"), { entityType: "idea" })).resolves.toEqual({ uuid: "u1" })
    const [url, init] = authFetch.mock.calls[0] as [string, RequestInit]
    const form = init.body as FormData
    expect(url).toBe("/api/v1/odo/asset/upload")
    expect([form.get("category"), form.get("entity_type"), form.has("entity_id")]).toEqual(["document", "idea", false])
  })

  it("sends nothing for a file odo-asset would refuse", async () => {
    const authFetch = vi.spyOn(odoAuth, "authFetch")
    await expect(odoAsset.upload(new File(["x"], "sheet.xlsx"), { entityType: "idea" })).rejects.toBeInstanceOf(UnsupportedFileError)
    expect(authFetch).not.toHaveBeenCalled()
  })

  it("asks for no files without a request", async () => {
    const authFetch = vi.spyOn(odoAuth, "authFetch")
    await expect(odoAsset.files([])).resolves.toEqual([])
    expect(authFetch).not.toHaveBeenCalled()
  })

  it("refuses an object URL for a file odo-asset leaves out", async () => {
    vi.spyOn(odoAuth, "authFetch").mockResolvedValue(new Response('{"files":[]}'))
    await expect(odoAsset.objectUrl("gone")).rejects.toThrow("unavailable")
  })
})
