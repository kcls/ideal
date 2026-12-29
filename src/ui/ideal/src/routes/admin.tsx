import { cn } from "cn"
import { useTranslation } from "react-i18next"
import { NavLink, Outlet, redirect, useLoaderData } from "react-router"

import { me } from "@/auth/me"
import { PERMS } from "@/auth/perms"
import { loadNamespaces } from "@/i18n"

/** The admin pages: reference data (categories, departments) and settings. */
export async function loader() {
  await Promise.all([loadNamespaces("admin"), me.load()])
  return {
    reference: me.can(PERMS.REFERENCE_ADMIN),
    settings: me.can(PERMS.SETTINGS_ADMIN),
  }
}

/** /admin itself: the first tab the caller may open. */
export async function indexLoader() {
  await me.load()
  throw redirect(
    me.can(PERMS.REFERENCE_ADMIN) ? "/admin/categories" : "/admin/settings"
  )
}

export function Component() {
  const { reference, settings } = useLoaderData<typeof loader>()
  const { t } = useTranslation("admin")
  const tabs = [
    ...(reference ? (["categories", "departments"] as const) : []),
    ...(settings ? (["settings"] as const) : []),
  ]
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-[26px] font-extrabold tracking-tight">
          {t("title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </header>
      <nav aria-label={t("tabs")}>
        <ul className="flex gap-1 border-b">
          {tabs.map((tab) => (
            <li key={tab}>
              <NavLink
                to={`/admin/${tab}`}
                className={({ isActive }) =>
                  cn(
                    "-mb-px inline-flex border-b-2 px-3 py-2 text-sm font-semibold",
                    isActive
                      ? "border-primary text-link"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  )
                }
              >
                {t(`tab.${tab}`)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  )
}
