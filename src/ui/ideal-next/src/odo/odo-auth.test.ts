import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { OdoAuthError as OdoAuthErrorType, odoAuth as OdoAuthType } from "./odo-auth"

// odo-auth.ts keeps the session in module state, so each test imports a fresh copy.
let odoAuth: typeof OdoAuthType
let OdoAuthError: typeof OdoAuthErrorType

type Handler = (body: Record<string, unknown>, headers: Headers) => Response | Promise<Response>
let routes: Record<string, Handler>
let calls: { path: string; body: Record<string, unknown>; headers: Headers }[]

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
const tokenResponse = (access_token: string, expires_in = 900) => ({ access_token, token_type: "Bearer", expires_in, refresh_expires_at: 0 })
const user = { id: 7, email: "staff@example.org", username: "staff", display_name: "Sam Staff" }

beforeEach(async () => {
  vi.resetModules()
  ;({ odoAuth, OdoAuthError } = await import("./odo-auth"))
  routes = {}
  calls = []
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const path = input.replace(/^\/api\/v1\/odo\/auth/, "")
    const headers = new Headers(init.headers)
    const body = init.body ? JSON.parse(String(init.body)) : {}
    calls.push({ path, body, headers })
    const handler = routes[path]
    if (!handler) throw new Error(`unexpected request: ${input}`)
    return handler(body, headers)
  })
})

afterEach(() => vi.unstubAllGlobals())

const paths = () => calls.map((c) => c.path)

describe("login", () => {
  it("returns the user and uses the token afterwards", async () => {
    routes["/login"] = () => json(200, { ...tokenResponse("tok-1"), user })
    routes["/api/v1/thing"] = (_, h) => json(200, { auth: h.get("Authorization") })
    expect(await odoAuth.login("staff", "pw")).toEqual({ email: "staff@example.org", displayName: "Sam Staff" })
    expect(calls[0].body).toEqual({ username: "staff", password: "pw" })
    const r = await odoAuth.authFetch("/api/v1/thing")
    expect(await r.json()).toEqual({ auth: "Bearer tok-1" })
  })

  it("treats a blank display name as none", async () => {
    routes["/login"] = () => json(200, { ...tokenResponse("tok-1"), user: { ...user, display_name: "  " } })
    expect((await odoAuth.login("staff", "pw")).displayName).toBeNull()
  })

  it("reports a refusal with its status and odo's error body", async () => {
    routes["/login"] = () => json(401, { code: "UNAUTHENTICATED", message: "Unauthenticated" })
    const err = await odoAuth.login("staff", "wrong").catch((e) => e)
    expect(err).toBeInstanceOf(OdoAuthError)
    expect(err).toMatchObject({ status: 401, code: "UNAUTHENTICATED" })
  })

  it("reports status 0 when odo-auth can't be reached", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("Failed to fetch")
    })
    await expect(odoAuth.login("staff", "pw")).rejects.toMatchObject({ status: 0 })
  })
})

describe("restore", () => {
  it("is null without a session, and asks nothing more", async () => {
    routes["/token/refresh"] = () => json(401, { code: "UNAUTHENTICATED", message: "no session" })
    expect(await odoAuth.restore()).toBeNull()
    expect(paths()).toEqual(["/token/refresh"])
  })

  it("refreshes, then validates for the display name", async () => {
    routes["/token/refresh"] = () => json(200, tokenResponse("tok-r"))
    routes["/token/validate"] = (b) =>
      json(200, { valid: b.token === "tok-r", error: "", claims: { user_id: 7, email: "staff@example.org", display_name: "Sam Staff", auth_method: "saml", issued_at: 0, expires_at: 0, session_id: "s" } })
    expect(await odoAuth.restore()).toEqual({ email: "staff@example.org", displayName: "Sam Staff" })
    expect(paths()).toEqual(["/token/refresh", "/token/validate"])
  })

  it("is null when validate rejects the token", async () => {
    routes["/token/refresh"] = () => json(200, tokenResponse("tok-r"))
    routes["/token/validate"] = () => json(200, { valid: false, error: "session revoked", claims: null })
    expect(await odoAuth.restore()).toBeNull()
  })

  it("passes on failures other than no session", async () => {
    routes["/token/refresh"] = () => json(502, {})
    await expect(odoAuth.restore()).rejects.toMatchObject({ status: 502 })
  })
})

describe("authFetch", () => {
  const signIn = async (expiresIn = 900) => {
    routes["/login"] = () => json(200, { ...tokenResponse("tok-1", expiresIn), user })
    await odoAuth.login("staff", "pw")
  }

  it("refreshes a token about to expire, once for concurrent requests", async () => {
    await signIn(10) // inside the refresh margin already
    routes["/token/refresh"] = () => json(200, tokenResponse("tok-2"))
    routes["/api/v1/thing"] = (_, h) => json(200, { auth: h.get("Authorization") })
    const [a, b] = await Promise.all([odoAuth.authFetch("/api/v1/thing"), odoAuth.authFetch("/api/v1/thing")])
    expect(await a.json()).toEqual({ auth: "Bearer tok-2" })
    expect(await b.json()).toEqual({ auth: "Bearer tok-2" })
    expect(paths().filter((p) => p === "/token/refresh")).toHaveLength(1)
  })

  it("ends the session as expired when the refresh token is refused", async () => {
    await signIn(10)
    routes["/token/refresh"] = () => json(401, {})
    const ended = vi.fn()
    odoAuth.onSessionEnded(ended)
    await expect(odoAuth.authFetch("/api/v1/thing")).rejects.toMatchObject({ status: 401 })
    expect(ended).toHaveBeenCalledExactlyOnceWith(true)
  })

  it("ends the session as expired on a 401, and hands back the response", async () => {
    await signIn()
    routes["/api/v1/thing"] = () => json(401, {})
    const ended = vi.fn()
    odoAuth.onSessionEnded(ended)
    expect((await odoAuth.authFetch("/api/v1/thing")).status).toBe(401)
    expect(ended).toHaveBeenCalledExactlyOnceWith(true)
  })

  it("keeps the session on other errors", async () => {
    await signIn()
    routes["/api/v1/thing"] = () => json(403, {})
    const ended = vi.fn()
    odoAuth.onSessionEnded(ended)
    expect((await odoAuth.authFetch("/api/v1/thing")).status).toBe(403)
    expect(ended).not.toHaveBeenCalled()
  })
})

describe("logout", () => {
  it("revokes the token and ends the session as not expired", async () => {
    routes["/login"] = () => json(200, { ...tokenResponse("tok-1"), user })
    routes["/logout"] = () => json(200, { success: true, message: "ok" })
    await odoAuth.login("staff", "pw")
    const ended = vi.fn()
    odoAuth.onSessionEnded(ended)
    await odoAuth.logout()
    const call = calls.find((c) => c.path === "/logout")!
    expect(call.body).toEqual({ access_token: "tok-1" })
    expect(call.headers.get("Authorization")).toBe("Bearer tok-1")
    expect(ended).toHaveBeenCalledExactlyOnceWith(false)
  })

  it("ends the session even when odo-auth can't be reached", async () => {
    routes["/login"] = () => json(200, { ...tokenResponse("tok-1"), user })
    routes["/logout"] = () => {
      throw new TypeError("Failed to fetch")
    }
    await odoAuth.login("staff", "pw")
    const ended = vi.fn()
    odoAuth.onSessionEnded(ended)
    await odoAuth.logout()
    expect(ended).toHaveBeenCalledExactlyOnceWith(false)
  })

  it("isn't undone by a refresh that was already in flight", async () => {
    let finishRefresh!: () => void
    routes["/login"] = () => json(200, { ...tokenResponse("tok-1", 10), user })
    routes["/token/refresh"] = () => new Promise<Response>((resolve) => (finishRefresh = () => resolve(json(200, tokenResponse("tok-2")))))
    routes["/logout"] = () => json(200, { success: true, message: "ok" })
    routes["/api/v1/thing"] = () => json(200, {})
    await odoAuth.login("staff", "pw")
    const pending = odoAuth.authFetch("/api/v1/thing")
    await vi.waitFor(() => expect(paths()).toContain("/token/refresh"))
    await odoAuth.logout()
    finishRefresh()
    await expect(pending).rejects.toMatchObject({ status: 401 })
    expect(paths()).not.toContain("/api/v1/thing")
  })
})

describe("working location", () => {
  /** A token shaped like odo-auth's; only its payload matters here. */
  const base64url = (text: string) =>
    btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
  const jwt = (claims: Record<string, unknown>) => `header.${base64url(JSON.stringify(claims))}.signature`
  const signInAt = async (orgUnit: string | undefined, expiresIn = 900) => {
    routes["/login"] = () => json(200, { ...tokenResponse(jwt({ sub: "7", org_unit: orgUnit }), expiresIn), user })
    await odoAuth.login("staff", "pw", orgUnit)
  }

  it("signs in at a location and reads it back from the token", async () => {
    await signInAt("unit-1")
    expect(calls[0].body).toEqual({ username: "staff", password: "pw", org_unit: "unit-1" })
    expect(odoAuth.orgUnit()).toBe("unit-1")
  })

  it("is null when the token carries none, or can't be read", async () => {
    await signInAt(undefined)
    expect(odoAuth.orgUnit()).toBeNull()
    routes["/login"] = () => json(200, { ...tokenResponse("not-a-jwt"), user })
    await odoAuth.login("staff", "pw")
    expect(odoAuth.orgUnit()).toBeNull()
  })

  it("reads base64url payloads", async () => {
    // These bytes encode with base64url's "-" and "_", which plain base64 doesn't use.
    const token = jwt({ display_name: "ÿÿÿ~~~", org_unit: "unit-1" })
    expect(token.split(".")[1]).toMatch(/[-_]/)
    routes["/login"] = () => json(200, { ...tokenResponse(token), user })
    await odoAuth.login("staff", "pw")
    expect(odoAuth.orgUnit()).toBe("unit-1")
  })

  it("switches by refreshing with the new location", async () => {
    await signInAt("unit-1")
    routes["/token/refresh"] = (b) => json(200, tokenResponse(jwt({ org_unit: b.org_unit })))
    await odoAuth.switchOrgUnit("unit-2")
    expect(calls.at(-1)).toMatchObject({ path: "/token/refresh", body: { org_unit: "unit-2" } })
    expect(odoAuth.orgUnit()).toBe("unit-2")
  })

  it("lets a plain refresh carry the location forward", async () => {
    await signInAt("unit-1", 10)
    routes["/token/refresh"] = () => json(200, tokenResponse(jwt({ org_unit: "unit-1" })))
    routes["/api/v1/thing"] = () => json(200, {})
    await odoAuth.authFetch("/api/v1/thing")
    expect(calls.find((c) => c.path === "/token/refresh")?.body).toEqual({})
  })

  it("waits for a refresh in flight before switching, since each one replaces the cookie", async () => {
    await signInAt("unit-1", 10)
    let finishFirst!: () => void
    routes["/token/refresh"] = (b) =>
      b.org_unit
        ? json(200, tokenResponse(jwt({ org_unit: b.org_unit })))
        : new Promise<Response>((resolve) => (finishFirst = () => resolve(json(200, tokenResponse(jwt({ org_unit: "unit-1" }))))))
    routes["/api/v1/thing"] = () => json(200, {})
    const fetching = odoAuth.authFetch("/api/v1/thing")
    await vi.waitFor(() => expect(paths()).toContain("/token/refresh"))
    const switching = odoAuth.switchOrgUnit("unit-2")
    await new Promise((r) => setTimeout(r, 0))
    expect(paths().filter((p) => p === "/token/refresh")).toHaveLength(1)
    finishFirst()
    await Promise.all([fetching, switching])
    expect(calls.filter((c) => c.path === "/token/refresh").map((c) => c.body)).toEqual([{}, { org_unit: "unit-2" }])
    expect(odoAuth.orgUnit()).toBe("unit-2")
  })

  it("stays put when odo-auth knows no such unit", async () => {
    await signInAt("unit-1")
    routes["/token/refresh"] = () => json(404, { code: "NOT_FOUND", message: "org unit unit-9 not found" })
    const ended = vi.fn()
    odoAuth.onSessionEnded(ended)
    await expect(odoAuth.switchOrgUnit("unit-9")).rejects.toMatchObject({ status: 404 })
    expect(odoAuth.orgUnit()).toBe("unit-1")
    expect(ended).not.toHaveBeenCalled()
  })

  it("ends the session as expired when the refresh token is refused", async () => {
    await signInAt("unit-1")
    routes["/token/refresh"] = () => json(401, {})
    const ended = vi.fn()
    odoAuth.onSessionEnded(ended)
    await expect(odoAuth.switchOrgUnit("unit-2")).rejects.toMatchObject({ status: 401 })
    expect(ended).toHaveBeenCalledExactlyOnceWith(true)
  })

  it("lists the user's SAML working locations", async () => {
    await signInAt(undefined)
    routes["/user/get"] = (b, h) => json(200, { ...user, working_org_unit_uuids: h.get("Authorization") && b.options ? ["unit-3"] : [] })
    expect(await odoAuth.samlWorkingLocations()).toEqual(["unit-3"])
    expect(calls.at(-1)?.body).toEqual({ options: { with_working_locations: true } })
    routes["/user/get"] = () => json(200, { ...user, working_org_unit_uuids: null })
    expect(await odoAuth.samlWorkingLocations()).toEqual([])
  })
})

describe("userHasPerm", () => {
  const signIn = async () => {
    routes["/login"] = () => json(200, { ...tokenResponse("tok-1"), user })
    await odoAuth.login("staff", "pw")
  }

  it("asks at an org unit by uuid, as the signed-in user", async () => {
    await signIn()
    routes["/authz/user-has-perm"] = (b, h) => json(200, { has_perm: h.get("Authorization") === "Bearer tok-1" && b.org_unit_uuid === "unit-1", user_id: 7, perm: b.perm })
    expect(await odoAuth.userHasPerm("acq.order.create", "unit-1")).toBe(true)
    expect(calls.at(-1)?.body).toEqual({ perm: "acq.order.create", org_unit_uuid: "unit-1" })
  })

  it("asks at the root with no org unit", async () => {
    await signIn()
    routes["/authz/user-has-perm"] = (b) => json(200, { has_perm: false, user_id: 7, perm: b.perm })
    expect(await odoAuth.userHasPerm("odo.admin", null)).toBe(false)
    expect(calls.at(-1)?.body).toEqual({ perm: "odo.admin", org_unit_uuid: null })
  })

  it("reports a failure rather than answering no", async () => {
    await signIn()
    routes["/authz/user-has-perm"] = () => json(404, { code: "NOT_FOUND", message: "org unit not found" })
    await expect(odoAuth.userHasPerm("acq.order.create", "unit-9")).rejects.toMatchObject({ name: "OdoAuthError", status: 404 })
  })

  it("starts a new session generation on sign-in and sign-out, not on refresh", async () => {
    const before = odoAuth.sessionGeneration()
    await signIn()
    const signedIn = odoAuth.sessionGeneration()
    expect(signedIn).not.toBe(before)
    routes["/token/refresh"] = () => json(200, tokenResponse("tok-2"))
    await odoAuth.switchOrgUnit("unit-2")
    expect(odoAuth.sessionGeneration()).toBe(signedIn)
    routes["/logout"] = () => json(200, {})
    await odoAuth.logout()
    expect(odoAuth.sessionGeneration()).not.toBe(signedIn)
  })
})

describe("SSO", () => {
  it("lists the options for an origin", async () => {
    routes["/saml/sso-configs"] = (b) => json(200, { sso_configs: [{ sp_id: 2, label: `Staff at ${b.origin}`, idp_id: 1 }], count: 1 })
    expect(await odoAuth.ssoConfigs("https://staff.example")).toEqual([{ sp_id: 2, label: "Staff at https://staff.example", idp_id: 1 }])
  })

  it("builds the start URL with the relay state encoded", () => {
    const url = new URL(odoAuth.ssoStartUrl(2, "https://staff.example/ui-shell/sign-in?returnTo=%2Fa%3Fb%3D1"), "https://staff.example")
    expect(url.pathname).toBe("/api/v1/odo/auth/saml/sso/initiate")
    expect(url.searchParams.get("sp_id")).toBe("2")
    expect(url.searchParams.get("relay_state")).toBe("https://staff.example/ui-shell/sign-in?returnTo=%2Fa%3Fb%3D1")
  })
})
