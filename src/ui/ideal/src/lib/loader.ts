import { data, redirect, type MiddlewareFunction } from "react-router"

import { ApiRequestError } from "@/api/client"
import { me } from "@/auth/me"
import type { PermCode } from "@/auth/perms"
import { session } from "@/auth/session"

/**
 * The error response for no access to IdeaL at all (the shell's check),
 * as against no access to one page: routes/error.tsx tells them apart.
 */
export const NO_APP_ACCESS = "no-app-access"

/** Turn an API 404 into a 404 route error response. */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise
  } catch (e) {
    if (e instanceof ApiRequestError && e.status === 404) {
      throw data(e.serverMessage ?? "Not found", { status: 404 })
    }
    throw e
  }
}

/** As orNotFound, and an API 403 into this page's "no access". */
export async function orRefused<T>(promise: Promise<T>): Promise<T> {
  try {
    return await orNotFound(promise)
  } catch (e) {
    if (e instanceof ApiRequestError && e.status === 403) {
      throw data(e.serverMessage ?? "Forbidden", { status: 403 })
    }
    throw e
  }
}

/** A numeric id route param; anything else is a 404. */
export function requireIdParam(value: string | undefined): number {
  const id = Number(value)
  if (!value || !/^\d+$/.test(value) || !Number.isSafeInteger(id) || id <= 0)
    throw data("Invalid id", { status: 404 })
  return id
}

/**
 * A URL's pathname relative to the app's base path, the form router
 * paths and redirects use. Request URLs in loaders carry the base.
 */
export function appPath(url: URL): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, "")
  return url.pathname.startsWith(base)
    ? url.pathname.slice(base.length) || "/"
    : url.pathname
}

export function loginRedirect(request: Request, expired = false) {
  const params = new URLSearchParams()
  const url = new URL(request.url)
  const to = appPath(url) + url.search + url.hash
  if (to !== "/") params.set("redirect_to", to)
  if (expired) params.set("session_expired", "1")
  const query = params.toString()
  return redirect(query ? `/login?${query}` : "/login")
}

/**
 * The app itself: signed in, and IdeaL's `me/get` answers, which needs
 * `ideal.access`. Without it there is no page to send the user to, so
 * they get the error page's "no access" notice (a 403) rather than a
 * redirect. Middleware runs before any loader below it, so a guarded
 * route's loaders never fire calls the user isn't allowed to make.
 */
export const requireAccess: MiddlewareFunction = async ({ request }) => {
  if (!session.isAuthenticated()) throw loginRedirect(request)
  try {
    await me.load()
  } catch (e) {
    if (e instanceof ApiRequestError && e.status === 403)
      throw data(NO_APP_ACCESS, { status: 403 })
    throw e
  }
}

/** Below the shell: users without the perm land on the home page. */
export function requirePerm(perm: PermCode): MiddlewareFunction {
  return async ({ request }) => {
    if (!session.isAuthenticated()) throw loginRedirect(request)
    await me.load()
    if (!me.can(perm)) throw redirect("/")
  }
}

/** As requirePerm, for a page open to holders of any of `perms`. */
export function requireAnyPerm(perms: PermCode[]): MiddlewareFunction {
  return async ({ request }) => {
    if (!session.isAuthenticated()) throw loginRedirect(request)
    await me.load()
    if (!perms.some((p) => me.can(p))) throw redirect("/")
  }
}

/**
 * Only accept same-app paths from `redirect_to`, so a crafted login link
 * cannot bounce the user to another site after signing in.
 */
export function safeRedirectTarget(value: string | null): string {
  return value &&
    value.startsWith("/") &&
    !value.startsWith("//") &&
    !value.startsWith("/\\")
    ? value
    : "/"
}
