import { useTranslation } from "react-i18next"
import { Outlet } from "react-router"

import { TopBar } from "@/components/top-bar"

/**
 * The signed-in layout: a skip link, the top bar, then the page. The
 * router's middleware (requireAccess) has loaded me/get before this
 * renders.
 */
export function Shell() {
  const { t } = useTranslation()
  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:start-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-card focus:px-4 focus:py-2 focus:shadow-card"
      >
        {t("app.skipToContent")}
      </a>
      <TopBar />
      <main
        id="main"
        tabIndex={-1}
        className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 outline-none sm:px-6"
      >
        <Outlet />
      </main>
    </div>
  )
}
