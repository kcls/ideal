import { useTranslation } from "react-i18next"
import { NavLink, Outlet } from "react-router"
import { PageHeading } from "@/components/page-heading"
import { cn } from "@/lib/utils"

const TABS = ["submitted", "following"] as const

/** The caller's own ideas and the ones they follow, each a tab with its own URL. */
export default function MyIdeas() {
  const { t } = useTranslation("feed")
  return (
    <div className="flex flex-col gap-6">
      <PageHeading title={t("mine.title")} description={t("mine.subtitle")} />
      <nav aria-label={t("mine.tabs")}>
        <ul className="flex gap-1 border-b">
          {TABS.map((tab) => (
            <li key={tab}>
              <NavLink
                to={`/my-ideas/${tab}`}
                className={({ isActive }) =>
                  cn(
                    "-mb-px inline-flex border-b-2 px-3 py-2 text-sm font-semibold",
                    isActive ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                  )
                }
              >
                {t(`mine.tab.${tab}`)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  )
}
