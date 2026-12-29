import { useEffect, useSyncExternalStore } from "react"
import { data, replace, type MiddlewareFunction } from "react-router"
import { odoAuth } from "@/odo/odo-auth"
import { session, useWorkingLocation } from "@/odo/session"
import { appPath, signInPath } from "@/odo/sign-in"

/**
 * Middleware for the route that holds every page but sign-in: they all need a session.
 * Middleware runs before any loader below it, so a page's loaders never call an API
 * without one. The sign-in page takes the guarded page's place in history, and signing
 * in replaces it in turn.
 */
export const requireAuth: MiddlewareFunction = ({ request }) => {
  if (!session.isAuthenticated()) throw replace(signInPath({ returnTo: appPath(new URL(request.url)) }))
}

/**
 * Permission checks for pages and controls. odo-auth answers them by the same rule
 * odo's APIs enforce, so the UI offers what the API will allow. Check where the API
 * will: at a record's own org unit to change it, at the working location to create
 * something there, at the root for org-wide actions.
 */
export type PermAt =
  /** The session's working location. Never held while the session has none. */
  | "working-location"
  /** No org unit: odo-auth checks at the root, as odo's APIs do for org-wide actions. */
  | "root"
  /** An org unit, by uuid. */
  | { orgUnit: string }

/** The org unit to ask about: a uuid, or null for the root. Undefined when there's none to ask about. */
function orgUnitFor(at: PermAt, workingLocation: string | null): string | null | undefined {
  if (at === "root") return null
  if (at === "working-location") return workingLocation ?? undefined
  return at.orgUnit
}

// odo-auth's answers for this session, by perm and org unit. A failed check isn't
// kept, so an outage doesn't hide anything for the rest of the session. Answers do
// outlast a change to the user's roles until they sign in again or reload.
let answers = new Map<string, boolean>()
let asking = new Map<string, Promise<boolean>>()
let answersFrom = odoAuth.sessionGeneration()
const listeners = new Set<() => void>()

const keyOf = (perm: string, orgUnit: string | null) => `${perm} @ ${orgUnit ?? "root"}`

function answerFor(key: string): boolean | undefined {
  return answersFrom === odoAuth.sessionGeneration() ? answers.get(key) : undefined
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** One request per perm and org unit, however many ask at once. */
function check(perm: string, orgUnit: string | null): Promise<boolean> {
  const generation = odoAuth.sessionGeneration()
  if (answersFrom !== generation) {
    answers = new Map()
    asking = new Map()
    answersFrom = generation
  }
  const key = keyOf(perm, orgUnit)
  const known = answers.get(key)
  if (known !== undefined) return Promise.resolve(known)
  const inFlight = asking.get(key)
  if (inFlight) return inFlight

  const request = odoAuth.userHasPerm(perm, orgUnit)
  asking.set(key, request)
  request.then(
    (allowed) => {
      if (asking.get(key) !== request) return
      asking.delete(key)
      answers.set(key, allowed)
      for (const listener of listeners) listener()
    },
    () => {
      if (asking.get(key) === request) asking.delete(key)
    },
  )
  return request
}

/**
 * Whether the signed-in user holds `perm` at `at`. Throws OdoAuthError when odo-auth
 * can't answer, so a caller can tell an outage from a refusal.
 */
export async function hasPerm(perm: string, at: PermAt): Promise<boolean> {
  const orgUnit = orgUnitFor(at, session.workingLocation())
  return orgUnit === undefined ? false : check(perm, orgUnit)
}

/** Why requirePerm refused a page. Its 403 carries it, and RouteError explains it. */
export type Refusal =
  /** Checked at the working location, and the session has none. */
  | "no-working-location"
  /** Not held at the working location; it may be held elsewhere. */
  | "not-here"
  /** Not held where it was checked. */
  | "not-held"

function refuse(refusal: Refusal) {
  return data({ refusal }, { status: 403 })
}

/**
 * Middleware for a page only users holding `perm` may open. Give it to a route under
 * the shell, beside its `lazy`, so it runs before the page loads:
 *
 *   { path: "reports", middleware: [requirePerm("acq.report.view", "working-location")], lazy: ... }
 *
 * A user without the perm gets a 403, shown in the shell; an outage is an error, not a 403.
 */
export function requirePerm(perm: string, at: PermAt): MiddlewareFunction {
  return async () => {
    if (at === "working-location" && !session.workingLocation()) throw refuse("no-working-location")
    if (!(await hasPerm(perm, at))) throw refuse(at === "working-location" ? "not-here" : "not-held")
  }
}

/**
 * Whether the signed-in user holds `perm` at `at`, to show or hide a control. False
 * until odo-auth answers, and when it can't, so a control never shows in error.
 * Pass undefined for `at` while the org unit isn't known yet (the record is still
 * loading): nothing is asked. Follows the working location as it changes.
 */
export function usePerm(perm: string, at: PermAt | undefined): boolean {
  const workingLocation = useWorkingLocation()
  const orgUnit = at === undefined ? undefined : orgUnitFor(at, workingLocation)
  const key = orgUnit === undefined ? null : keyOf(perm, orgUnit)
  const allowed = useSyncExternalStore(subscribe, () => (key === null ? undefined : answerFor(key)))
  useEffect(() => {
    // The store re-renders with the answer; a failure leaves it false until remounted.
    if (orgUnit !== undefined) check(perm, orgUnit).catch(() => {})
  }, [perm, orgUnit])
  return allowed ?? false
}
