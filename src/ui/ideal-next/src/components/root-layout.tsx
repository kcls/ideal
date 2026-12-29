import { useEffect } from "react"
import { useTranslation } from "react-i18next"
import { Outlet, ScrollRestoration, useMatches, useNavigation } from "react-router"
import { DirectionProvider } from "@/components/ui/direction"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import type { RouteHandle } from "@/router"

/** App-wide providers and chrome-free bits; the sign-in page and the signed-in shell sit below. */
export function RootLayout() {
  const { t, i18n } = useTranslation(["common", "nav"])
  const navigation = useNavigation()
  const matches = useMatches()

  // Document title from the deepest route with a titleKey.
  const titleKey =
    [...matches].reverse().map((m) => (m.handle as RouteHandle | undefined)?.titleKey).find(Boolean) ?? "ideas"
  useEffect(() => {
    document.title = t("common:pageTitle", { page: t(`nav:${titleKey}`) })
  }, [t, titleKey])

  return (
    <DirectionProvider dir={i18n.dir()}>
      <TooltipProvider delayDuration={300}>
        {navigation.state === "loading" && (
          <div className="fixed inset-x-0 top-0 z-50 h-0.5 animate-pulse bg-brand" role="progressbar" aria-label={t("loading")} />
        )}
        <Outlet />
        <Toaster position="bottom-right" closeButton />
        <ScrollRestoration />
      </TooltipProvider>
    </DirectionProvider>
  )
}
