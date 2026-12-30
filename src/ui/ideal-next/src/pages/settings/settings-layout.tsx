import { Suspense } from "react"
import { useTranslation } from "react-i18next"
import { NavLink, Outlet } from "react-router"
import { Skeleton } from "@/components/ui/skeleton"
import { PageHeading } from "@/components/page-heading"
import { cn } from "@/lib/utils"

const SECTIONS = ["display", "accessibility", "location", "notifications"] as const

export default function SettingsLayout() {
  const { t } = useTranslation("settings")
  return (
    <>
      <PageHeading title={t("title")} description={t("intro")} />
      <div className="mt-8 grid gap-8 md:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label={t("sections")} className="md:sticky md:top-24 md:self-start">
          <ul className="flex flex-wrap gap-1 md:flex-col">
            {SECTIONS.map((s) => (
              <li key={s}>
                <NavLink
                  to={`/settings/${s}`}
                  preventScrollReset
                  className={({ isActive }) =>
                    cn(
                      "inline-flex h-10 w-full items-center rounded-md px-3 text-sm font-semibold text-muted-foreground hover:bg-accent hover:text-foreground",
                      isActive && "bg-accent text-accent-foreground",
                    )
                  }
                >
                  {t(`nav.${s}`)}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="min-w-0">
          <Suspense fallback={<Skeleton className="h-64" />}>
            <Outlet />
          </Suspense>
        </div>
      </div>
    </>
  )
}
