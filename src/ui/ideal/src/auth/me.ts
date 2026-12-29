import { useSyncExternalStore } from "react"

import { api, type Me, type Preferences } from "@/api/ideal"
import type { PermCode } from "@/auth/perms"
import { session } from "@/auth/session"

/**
 * The signed-in user as IdeaL sees them (`me/get`): their name, the IdeaL
 * permissions they hold and their preferences. Permission checks read
 * this list, which the API works out as its own checks do (at the root
 * org unit), so the UI hides what the API would refuse. It is kept apart
 * from the odo session (auth/session.ts), which knows only the odo user.
 */
let current: Me | null = null
let loading: Promise<Me> | null = null
const listeners = new Set<() => void>()

function set(value: Me | null) {
  current = value
  for (const listener of listeners) listener()
}

session.onUserChanged(() => {
  loading = null
  set(null)
})

export const me = {
  /** Fetched once a session. */
  load(): Promise<Me> {
    loading ??= api.me().then(
      (m) => {
        set(m)
        return m
      },
      (e) => {
        loading = null
        throw e
      }
    )
    return loading
  },
  get: () => current,
  /** Whether the loaded user holds `perm`; false before the load. */
  can: (perm: PermCode) => current?.permissions.includes(perm) ?? false,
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

export function useMe(): Me | null {
  return useSyncExternalStore(subscribe, () => current)
}

export function useCan(perm: PermCode): boolean {
  return useSyncExternalStore(subscribe, () => me.can(perm))
}
