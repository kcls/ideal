import { afterEach, describe, expect, it, vi } from "vitest"
import { appLink, odoNotify, timeAgo } from "./odo-notify"
import { odoAuth } from "./odo-auth"
import { OdoApiError } from "./odo-api"

function sent(authFetch: { mock: { calls: unknown[][] } }, call = 0): { url: unknown; body: unknown } {
  const [url, init] = authFetch.mock.calls[call] as [string, RequestInit]
  return { url, body: JSON.parse(init.body as string) }
}

describe("odoNotify", () => {
  afterEach(() => vi.restoreAllMocks())

  it("lists one app's inbox", async () => {
    const inbox = { notifications: [], total: 0, unread_count: 0 }
    const authFetch = vi.spyOn(odoAuth, "authFetch").mockResolvedValue(new Response(JSON.stringify(inbox)))
    await expect(odoNotify.inbox("ideal")).resolves.toEqual(inbox)
    expect(sent(authFetch)).toEqual({ url: "/api/v1/odo/notify/inbox/list", body: { limit: 20, offset: 0, source_service: "ideal" } })
  })

  it("marks one read by delivery_id, which odo-notify reads (not the spec's id)", async () => {
    const authFetch = vi.spyOn(odoAuth, "authFetch").mockResolvedValue(new Response('{"success":true}'))
    await odoNotify.markRead(42)
    expect(sent(authFetch)).toEqual({ url: "/api/v1/odo/notify/inbox/mark-read", body: { delivery_id: 42 } })
  })

  it("marks all read for the app only", async () => {
    const authFetch = vi.spyOn(odoAuth, "authFetch").mockResolvedValue(new Response('{"success":true}'))
    await odoNotify.markAllRead("ideal")
    expect(sent(authFetch).body).toEqual({ source_service: "ideal" })
  })

  it("throws odo's error with its status", async () => {
    vi.spyOn(odoAuth, "authFetch").mockResolvedValue(new Response('{"code":"NOT_FOUND"}', { status: 404 }))
    await expect(odoNotify.markRead(1)).rejects.toMatchObject({ name: "OdoApiError", status: 404, code: "NOT_FOUND" })
  })

  it("throws status 0 when the API can't be reached", async () => {
    vi.spyOn(odoAuth, "authFetch").mockRejectedValue(new TypeError("Failed to fetch"))
    await expect(odoNotify.inbox(null)).rejects.toEqual(new OdoApiError(0))
  })
})

describe("appLink", () => {
  it("follows paths in the app", () => {
    expect(appLink("/ideas/12")).toBe("/ideas/12")
  })

  it("leads nowhere else", () => {
    for (const url of [null, undefined, "", "https://example.org/ideas/12", "//example.org", "/\\example.org", "javascript:alert(1)"]) {
      expect(appLink(url)).toBeNull()
    }
  })
})

describe("timeAgo", () => {
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" })
  const now = new Date("2026-12-29T12:00:00Z")

  it("counts minutes, then hours, then days", () => {
    expect(timeAgo("2026-12-29T11:55:00Z", now, rtf)).toBe("5 minutes ago")
    expect(timeAgo("2026-12-29T09:00:00Z", now, rtf)).toBe("3 hours ago")
    expect(timeAgo("2026-12-28T10:00:00Z", now, rtf)).toBe("yesterday")
  })

  it("never says a notification is from the future", () => {
    expect(timeAgo("2026-12-29T12:01:00Z", now, rtf)).toBe("this minute")
  })
})
