import { useSyncExternalStore } from "react"
import { data, type MiddlewareFunction } from "react-router"
import { api, type Me, type Preferences } from "@/api/ideal"
import { odoAuth } from "@/odo/odo-auth"
import { OdoApiError } from "@/odo/odo-api"

/**
 * The signed-in user as IdeaL sees them (`me/get`): the organisation's time zone, which
 * dates are shown in, and their preferences. Loaded once a session, by requireIdeal.
 */
let current: Me | null = null
let loading: Promise<Me> | null = null
let loadedFor = odoAuth.sessionGeneration()
const listeners = new Set<() => void>()

function set(value: Me | null) {
  current = value
  for (const listener of listeners) listener()
}

/** Forget a user from an earlier session. */
function forgetStale() {
  if (loadedFor === odoAuth.sessionGeneration()) return
  loadedFor = odoAuth.sessionGeneration()
  loading = null
  current = null
}

export const me = {
  load(): Promise<Me> {
    forgetStale()
    loading ??= api.me().then(
      (m) => {
        set(m)
        return m
      },
      (e) => {
        loading = null
        throw e
      },
    )
    return loading
  },
  /** After the API has changed the preferences. */
  setPreferences(preferences: Preferences) {
    if (!current) return
    const next = { ...current, preferences }
    loading = Promise.resolve(next)
    set(next)
  },
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The loaded user; requireIdeal has loaded it before any page renders. */
export function useMe(): Me | null {
  return useSyncExternalStore(subscribe, () => current)
}

/**
 * Middleware for every IdeaL page: me/get answers only holders of ideal.access, so its
 * 403 is the refusal RouteError explains, and anything else it needs is loaded before a
 * page's own loaders run.
 */
export const requireIdeal: MiddlewareFunction = async () => {
  try {
    await me.load()
  } catch (e) {
    if (e instanceof OdoApiError && e.status === 403) throw data({ refusal: "not-held" }, { status: 403 })
    throw e
  }
}
