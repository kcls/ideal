import type { DataRouter } from "react-router"
import { session } from "@/odo/session"
import { appPath, signInPath } from "@/odo/sign-in"

/**
 * Starts the app: restores any session from odo-auth's cookie, then loads the router.
 * In that order, because creating the router starts the first navigation, and its
 * guard (requireAuth) must see the restored session: otherwise a reload with a valid
 * session lands on the sign-in page. From then on, the end of the session goes to
 * sign-in; after an expired one, signing in again comes back to the same page.
 *
 *   const router = await startSession(() => import("./router").then((m) => m.router))
 */
export async function startSession(loadRouter: () => Promise<DataRouter>): Promise<DataRouter> {
  await session.init()
  const router = await loadRouter()
  session.onSessionEnded((expired) => {
    const to = expired ? signInPath({ returnTo: appPath(window.location), reason: "expired" }) : signInPath()
    void router.navigate(to, { replace: true })
  })
  return router
}
