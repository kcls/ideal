// URLs for the sign-in page. Router paths: relative to the app's base path.

export const SIGN_IN_REASONS = ["expired"] as const
export type SignInReason = (typeof SIGN_IN_REASONS)[number]

/**
 * Only same-app paths are allowed as return targets, so a crafted sign-in link cannot
 * bounce someone to another site. Browsers read "/\" as "//", hence that check.
 */
export function safeReturnTo(v: string | null | undefined): string {
  return v && v.startsWith("/") && !v.startsWith("//") && !v.startsWith("/\\") && !v.startsWith("/sign-in") ? v : "/"
}

export function parseReason(v: string | null): SignInReason | null {
  return (SIGN_IN_REASONS as readonly string[]).includes(v ?? "") ? (v as SignInReason) : null
}

/** The sign-in page, with where to go afterwards and why sign-in is needed. */
export function signInPath({ returnTo, reason }: { returnTo?: string; reason?: SignInReason } = {}): string {
  const p = new URLSearchParams()
  const to = safeReturnTo(returnTo)
  if (to !== "/") p.set("returnTo", to)
  if (reason) p.set("reason", reason)
  const q = p.toString()
  return q ? `/sign-in?${q}` : "/sign-in"
}

/**
 * A URL as a router path: its path relative to the base path, then search and hash.
 * Request URLs in loaders and middleware, and window.location, carry the base.
 */
export function appPath(url: { pathname: string; search: string; hash: string }, base: string = import.meta.env.BASE_URL): string {
  const prefix = base.replace(/\/+$/, "")
  let path = url.pathname
  if (prefix && (path === prefix || path.startsWith(`${prefix}/`))) path = path.slice(prefix.length) || "/"
  return path + url.search + url.hash
}
