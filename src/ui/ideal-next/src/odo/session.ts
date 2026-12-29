import { useSyncExternalStore } from "react"
import { odoAuth, OdoAuthError, type SessionUser, type SsoConfig } from "@/odo/odo-auth"
import { signInPath } from "@/odo/sign-in"
import { storage } from "@/odo/storage"

export type { SessionUser, SsoConfig } from "@/odo/odo-auth"

/**
 * The signed-in user and their working location, over the odo-auth client
 * (odo-auth.ts). The rest of the app talks to this module only.
 *
 * The working location lives in the session: odo-auth puts it in the access token's
 * `org_unit` claim, where every odo service reads it. As in Current, the device
 * remembers the last one chosen and a new session starts there.
 */

/**
 * The working location last chosen on this device: an org unit's uuid. Named for Odo, not
 * the app, so every Odo UI served from the same site shares it: a location chosen in one
 * is where the next sign-in to any of them starts.
 */
export const REMEMBERED_LOCATION_KEY = "odo:working-location"

let currentUser: SessionUser | null = null
let currentLocation: string | null = null
const listeners = new Set<() => void>()
let sessionEndedHandler: (expired: boolean) => void = () => {}

/** Publish the user, and the working location their token now carries. */
function setUser(user: SessionUser | null) {
  currentUser = user
  currentLocation = user ? odoAuth.orgUnit() : null
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** odo-auth looks up nothing else in a sign-in or refresh, so a 404 means the unit. */
function isUnknownOrgUnit(e: unknown): boolean {
  return e instanceof OdoAuthError && e.status === 404
}

/**
 * Give a session that has no working location the one this device remembers, else
 * the first that the user's SAML sign-ins recorded. A unit odo-auth no longer knows
 * (closed, or the org tree was rebuilt) is forgotten. Best effort: a session without
 * a working location still works, and Settings can set one.
 */
async function applyDefaultLocation(): Promise<void> {
  if (odoAuth.orgUnit()) return
  const remembered = storage.get<string>(REMEMBERED_LOCATION_KEY)
  if (remembered) {
    try {
      await odoAuth.switchOrgUnit(remembered)
      return
    } catch (e) {
      if (!isUnknownOrgUnit(e)) return
      storage.remove(REMEMBERED_LOCATION_KEY)
    }
  }
  try {
    const [recorded] = await odoAuth.samlWorkingLocations()
    if (recorded) await odoAuth.switchOrgUnit(recorded)
  } catch {
    // None, then.
  }
}

/** A session restored from the refresh cookie, with its working location settled; null without one. */
async function restore(): Promise<SessionUser | null> {
  const user = await odoAuth.restore()
  if (user) await applyDefaultLocation()
  return user
}

export const session = {
  /** Call once before the router starts, so its guard sees the final state. */
  async init(): Promise<void> {
    // `expired` is true when the session lapsed, false on a deliberate sign-out.
    odoAuth.onSessionEnded((expired) => {
      const wasSignedIn = currentUser !== null
      setUser(null)
      if (wasSignedIn) sessionEndedHandler(expired)
    })
    // Restore a session from the refresh cookie, if there is one. If odo-auth can't
    // be reached, start signed out: the sign-in page says so when it's tried.
    setUser(await restore().catch(() => null))
  },

  /** What to do when the session ends; main.tsx registers this. */
  onSessionEnded(handler: (expired: boolean) => void) {
    sessionEndedHandler = handler
  },

  user: () => currentUser,
  isAuthenticated: () => currentUser !== null,

  /**
   * Signs in at the working location this device remembers, as Current does.
   * Throws OdoAuthError; status 401 means odo-auth refused the username and password.
   */
  async login(username: string, password: string): Promise<SessionUser> {
    const remembered = storage.get<string>(REMEMBERED_LOCATION_KEY) ?? undefined
    let user: SessionUser
    try {
      user = await odoAuth.login(username, password, remembered)
    } catch (e) {
      // Signing in must not depend on a location odo-auth has since lost.
      if (!remembered || !isUnknownOrgUnit(e)) throw e
      storage.remove(REMEMBERED_LOCATION_KEY)
      user = await odoAuth.login(username, password)
    }
    await applyDefaultLocation()
    setUser(user)
    return user
  },

  /** Ends the session, which sends main.tsx's handler to the sign-in page. */
  logout: () => odoAuth.logout(),

  /** The session's working location (an org unit's uuid); null when it has none. */
  workingLocation: () => currentLocation,

  /**
   * Move the session to another working location, and remember it on this device for
   * the next sign-in. Throws OdoAuthError; the session stays where it was.
   */
  async setWorkingLocation(orgUnit: string): Promise<void> {
    await odoAuth.switchOrgUnit(orgUnit)
    storage.set(REMEMBERED_LOCATION_KEY, orgUnit)
    setUser(currentUser)
  },

  /** The SSO options odo-auth offers this site, by the page's origin. */
  listSSOConfigs(): Promise<SsoConfig[]> {
    return odoAuth.ssoConfigs(window.location.origin)
  },

  /** Leaves the app for the identity provider; the browser comes back to the sign-in page. */
  startSSOLogin(spId: number, returnTo: string) {
    // BASE_URL carries the configured base path; signInPath() is router-relative.
    const relayState = new URL(`${import.meta.env.BASE_URL}${signInPath({ returnTo }).slice(1)}`, window.location.origin)
    window.location.href = odoAuth.ssoStartUrl(spId, relayState.toString())
  },

  /** Back from the identity provider: odo-auth has set the refresh cookie. */
  async completeSSOLogin(): Promise<SessionUser | null> {
    const user = await restore()
    setUser(user)
    return user
  },
}

export function useCurrentUser(): SessionUser | null {
  return useSyncExternalStore(subscribe, () => currentUser)
}

/**
 * The signed-in user, for components inside the shell. The shell route's guard and
 * AppShell (which renders nothing without a user) make null impossible there.
 */
export function useUser(): SessionUser {
  const user = useCurrentUser()
  if (!user) throw new Error("useUser() used outside the signed-in shell")
  return user
}

/** The session's working location (an org unit's uuid); null when it has none. */
export function useWorkingLocation(): string | null {
  return useSyncExternalStore(subscribe, () => currentLocation)
}

/** What to call someone: odo's display name, else their email. */
export function displayName(user: SessionUser): string {
  return user.displayName ?? user.email
}

/** The first word of a name, for a greeting. */
export function firstName(name: string): string {
  return name.split(/\s+/)[0] ?? name
}
