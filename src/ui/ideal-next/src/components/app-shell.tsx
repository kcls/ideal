import { Suspense, useEffect, useRef } from "react"
import { useTranslation } from "react-i18next"
import { Outlet, useLocation } from "react-router"
import { frame } from "@/frame"
import { usePrefs, useShowSidebar } from "@/lib/prefs"
import { useCurrentUser } from "@/odo/session"
import { cn } from "@/lib/utils"
import { PageSkeleton } from "@/components/page-skeleton"
import { Sidebar, TopBar } from "@/components/sidebar"

/** Pages that share a heading (detail tabs, settings sections) keep focus where it is. */
function pageKey(pathname: string) {
  const s = pathname.split("/").filter(Boolean)
  return s[0] ?? ""
}

function focusHeading(tries = 20) {
  const h = document.querySelector<HTMLElement>("main h1")
  if (h) h.focus({ preventScroll: true })
  else if (tries > 0) requestAnimationFrame(() => focusHeading(tries - 1))
}

/** The signed-in layout: top bar, optional side bar, routed page. The router's guard has ensured a session. */
export function AppShell() {
  const { t } = useTranslation("common")
  const location = useLocation()
  const lastKey = useRef<string | null>(null)
  const { prefs } = usePrefs()
  const showSidebar = useShowSidebar()
  const user = useCurrentUser()

  // Move focus to the new page's h1 after client-side navigation (not on first load).
  useEffect(() => {
    const key = pageKey(location.pathname)
    if (lastKey.current !== null && lastKey.current !== key) focusHeading()
    lastKey.current = key
  }, [location.pathname])

  // The session just ended and main.tsx is moving to the sign-in page. Rendering nothing
  // until then lets everything below rely on a signed-in user (useUser()).
  if (!user) return null

  return (
    <div className="min-h-svh bg-sidebar">
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById("main")?.focus()
        }}
        className="sr-only z-50 rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground focus:not-sr-only focus:fixed focus:start-4 focus:top-3"
      >
        {t("skipToContent")}
      </a>
      <TopBar />
      <div
        className={cn(
          showSidebar && "md:grid",
          showSidebar && (prefs.sidebarCollapsed ? "md:grid-cols-[3.5rem_minmax(0,1fr)]" : "md:grid-cols-[16rem_minmax(0,1fr)]"),
        )}
      >
        {showSidebar && <Sidebar />}
        {/* Content panel: the top bar and side bar frame it like one piece of chrome. */}
        <div
          className={cn(
            "flex min-w-0 flex-col bg-background md:border-t",
            "min-h-[calc(100svh-3.5rem)]",
            showSidebar && "md:rounded-ss-xl md:border-s",
          )}
        >
          <main id="main" tabIndex={-1} className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 outline-none sm:px-6 lg:px-8 lg:py-10">
            <Suspense fallback={<PageSkeleton />}>
              <Outlet />
            </Suspense>
          </main>
          {frame.footer && (
            <footer className="border-t">
              <div className="mx-auto max-w-6xl px-4 py-6 text-sm text-muted-foreground sm:px-6 lg:px-8">
                <p>{t("footer")}</p>
              </div>
            </footer>
          )}
        </div>
      </div>
    </div>
  )
}
