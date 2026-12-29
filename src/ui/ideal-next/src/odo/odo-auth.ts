import type { components } from "@/odo/api/odo-auth"

/**
 * A small client for odo-auth, typed from odo's published spec (src/odo/api,
 * scripts/generate-odo-types.sh). session.ts makes the sign-in calls and
 * permissions.ts the permission checks; clients for other odo APIs (odo-org.ts) send
 * their requests through authFetch.
 *
 * odo-auth keeps the session in an HttpOnly refresh cookie; the access token lives
 * only in this module, so nothing about the user is kept in browser storage.
 */

type Schemas = components["schemas"]

const BASE = "/api/v1/odo/auth"

/** Refresh this long before the access token expires, so it never lapses mid-request. */
const EXPIRY_MARGIN_MS = 30_000

/**
 * odo-auth's public SAML endpoints are left out of its published spec (they sit
 * behind its `saml` build feature), so this mirrors SsoConfigItem in odo-auth's
 * saml.rs at the release the spec comes from.
 */
export interface SsoConfig {
  sp_id: number
  label: string | null
  idp_id: number | null
}

/** The signed-in user, as both sign-in and a restored session describe them. */
export interface SessionUser {
  email: string
  /** odo's display name; null when it has none. */
  displayName: string | null
}

/** A refused or failed request: the HTTP status (0 when odo-auth was never reached) and odo's error body. */
export class OdoAuthError extends Error {
  readonly status: number
  readonly code?: string
  readonly field?: string

  constructor(status: number, body: { code?: string; message?: string; field?: string } = {}) {
    super(body.message || (status ? `odo-auth answered ${status}` : "odo-auth could not be reached"))
    this.name = "OdoAuthError"
    this.status = status
    this.code = body.code
    this.field = body.field
  }
}

let token: { value: string; expiresAt: number; orgUnit: string | null } | null = null
let refreshing: Promise<void> | null = null
/** Bumped when the session ends, so a refresh already in flight cannot bring it back. */
let generation = 0
const endedListeners = new Set<(expired: boolean) => void>()

function setToken(r: { access_token: string; expires_in: number }) {
  token = { value: r.access_token, expiresAt: Date.now() + r.expires_in * 1000, orgUnit: orgUnitClaim(r.access_token) }
}

/**
 * The access token's `org_unit` claim: the session's working location, as a uuid.
 * Read, not verified; odo's services verify the token. validate doesn't return it.
 */
function orgUnitClaim(jwt: string): string | null {
  try {
    const payload = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")
    const claims = JSON.parse(atob(payload)) as { org_unit?: unknown }
    return typeof claims.org_unit === "string" ? claims.org_unit : null
  } catch {
    return null
  }
}

/** Forget the token and, if there was a session, tell the listeners it ended. */
function endSession(expired: boolean) {
  generation++
  const hadSession = token !== null
  token = null
  if (hadSession) for (const listener of endedListeners) listener(expired)
}

async function post<T>(path: string, body: unknown, bearer?: string): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" }
  if (bearer) headers.Authorization = `Bearer ${bearer}`
  let response: Response
  try {
    response = await fetch(`${BASE}${path}`, { method: "POST", headers, body: JSON.stringify(body) })
  } catch {
    throw new OdoAuthError(0)
  }
  if (!response.ok) {
    throw new OdoAuthError(response.status, await response.json().catch(() => ({})))
  }
  return response.json() as Promise<T>
}

/** A POST to odo-auth as the signed-in user, through authFetch. */
async function authPost<T>(path: string, body: unknown): Promise<T> {
  const response = await odoAuth.authFetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new OdoAuthError(response.status, await response.json().catch(() => ({})))
  return response.json() as Promise<T>
}

/**
 * One refresh at a time, since each one replaces the refresh cookie: a second sent
 * with the old cookie would be refused. A plain refresh shares one in flight, and
 * odo-auth carries the working location forward. A refresh that switches the working
 * location waits for the one in flight, then goes on its own.
 */
function refresh(orgUnit?: string): Promise<void> {
  if (refreshing && orgUnit === undefined) return refreshing
  const startedIn = generation
  const body: Schemas["RefreshRequest"] = orgUnit === undefined ? {} : { org_unit: orgUnit }
  const next: Promise<void> = (refreshing ?? Promise.resolve())
    .catch(() => {})
    .then(() => post<Schemas["RefreshResponse"]>("/token/refresh", body))
    .then((r) => {
      if (generation === startedIn) setToken(r)
    })
    .finally(() => {
      if (refreshing === next) refreshing = null
    })
  refreshing = next
  return next
}

/** A current access token, refreshed first when it is about to expire. */
async function accessToken(): Promise<string> {
  if (token && token.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return token.value
  try {
    await refresh()
  } catch (e) {
    // The refresh token itself has expired or been revoked.
    if (e instanceof OdoAuthError && e.status === 401) endSession(true)
    throw e
  }
  if (!token) throw new OdoAuthError(401)
  return token.value
}

export const odoAuth = {
  /**
   * Sign in with a username and password, optionally at a working location (an org
   * unit's uuid). A 401 means odo-auth refused them, or the user may not sign in at
   * that location; a 404 means it knows no such unit.
   */
  async login(username: string, password: string, orgUnit?: string): Promise<SessionUser> {
    const body: Schemas["LoginRequest"] = { username, password, org_unit: orgUnit }
    const r = await post<Schemas["LoginResponse"]>("/login", body)
    generation++
    setToken(r)
    return { email: r.user.email, displayName: r.user.display_name.trim() || null }
  },

  /**
   * The session the refresh cookie holds, or null when there is none. Also how a
   * SAML sign-in finishes: odo-auth's SAML endpoint sets that cookie.
   */
  async restore(): Promise<SessionUser | null> {
    try {
      await refresh()
    } catch (e) {
      if (e instanceof OdoAuthError && e.status === 401) return null
      throw e
    }
    if (!token) return null
    // The token carries no display name; validate adds it from odo's user record.
    const body: Schemas["ValidateRequest"] = { token: token.value }
    const v = await post<Schemas["ValidateTokenResponse"]>("/token/validate", body)
    if (!v.valid || !v.claims) {
      token = null
      return null
    }
    return { email: v.claims.email, displayName: v.claims.display_name?.trim() || null }
  },

  /** Ends the session here even if odo-auth can't be reached. */
  async logout(): Promise<void> {
    const current = token?.value
    try {
      const body: Schemas["LogoutRequest"] = { access_token: current ?? null }
      await post<Schemas["LogoutResponse"]>("/logout", body, current)
    } catch {
      // Signed out locally regardless; the server's session times out on its own.
    } finally {
      endSession(false)
    }
  },

  /**
   * fetch() for odo APIs: adds the access token, refreshing it first when needed. A
   * 401 ends the session as expired. Other statuses are the caller's to handle.
   */
  async authFetch(input: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers)
    headers.set("Authorization", `Bearer ${await accessToken()}`)
    const response = await fetch(input, { ...init, headers })
    if (response.status === 401) endSession(true)
    return response
  },

  /** The session's working location (an org unit's uuid), or null when it has none. */
  orgUnit(): string | null {
    return token?.orgUnit ?? null
  },

  /**
   * Move the session to another working location. odo-auth issues a new token
   * carrying it; a 404 means it knows no such unit, and the session stays where it was.
   */
  async switchOrgUnit(orgUnit: string): Promise<void> {
    try {
      await refresh(orgUnit)
    } catch (e) {
      if (e instanceof OdoAuthError && e.status === 401) endSession(true)
      throw e
    }
  },

  /** The working locations odo-auth recorded from the user's SAML sign-ins, as uuids. */
  async samlWorkingLocations(): Promise<string[]> {
    const body: Schemas["GetUserRequest"] = { options: { with_working_locations: true } }
    const user = await authPost<Schemas["UserResponse"]>("/user/get", body)
    return user.working_org_unit_uuids ?? []
  },

  /**
   * Whether the signed-in user holds `perm` at an org unit (a uuid), or with null at
   * the root, which is how odo's APIs check org-wide actions. odo-auth answers 404 for
   * a unit it doesn't know.
   */
  async userHasPerm(perm: string, orgUnit: string | null): Promise<boolean> {
    const body: Schemas["UserHasPermRequest"] = { perm, org_unit_uuid: orgUnit }
    const r = await authPost<Schemas["AuthzPermResponse"]>("/authz/user-has-perm", body)
    return r.has_perm
  },

  /** Changes whenever a session starts or ends, so answers kept about the user can be dropped. */
  sessionGeneration: () => generation,

  /** Called with expired=true when the session lapsed, false on sign-out. */
  onSessionEnded(listener: (expired: boolean) => void): () => void {
    endedListeners.add(listener)
    return () => endedListeners.delete(listener)
  },

  /** The SSO options odo-auth has for a site, by its origin. */
  async ssoConfigs(origin: string): Promise<SsoConfig[]> {
    const r = await post<{ sso_configs: SsoConfig[] }>("/saml/sso-configs", { origin })
    return r.sso_configs
  },

  /**
   * Where to send the browser to sign in through an SSO option. odo-auth sends it on
   * to the identity provider, and afterwards back to relayState with ?sso=1 added
   * (or ?error=<code> when it refuses the account).
   */
  ssoStartUrl(spId: number, relayState: string): string {
    const q = new URLSearchParams({ sp_id: String(spId), relay_state: relayState })
    return `${BASE}/saml/sso/initiate?${q}`
  },
}
