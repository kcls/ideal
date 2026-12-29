import { cn } from "cn"
import { ChevronDownIcon, PlusIcon } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Link, NavLink, useLocation } from "react-router"

import { useCan, useMe } from "@/auth/me"
import { PERMS } from "@/auth/perms"
import { Brand } from "@/components/brand"
import { NotificationBell } from "@/components/notification-bell"
import { SearchBox } from "@/components/search-box"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { UserMenu } from "@/components/user-menu"
import { MANAGE, NAV } from "@/lib/nav"

const pill =
  "rounded-full px-4 py-2 text-[13.5px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
const currentPill = "bg-accent font-bold text-accent-foreground hover:bg-accent"

/**
 * The prototype's warm top bar: the brand, the pages as pills, the
 * search, then the account menu. On a narrow screen the search takes a
 * row of its own (the prototype hid it).
 */
export function TopBar() {
  const { t } = useTranslation()
  const permissions = useMe()?.permissions ?? []
  const canWrite = useCan(PERMS.IDEA_WRITE)
  const { pathname } = useLocation()
  const manage = MANAGE.filter((item) =>
    item.anyPerm.some((p) => permissions.includes(p))
  )
  const inManage = manage.some(
    (item) => pathname === item.path || pathname.startsWith(`${item.path}/`)
  )
  const items = NAV.filter(
    (item) => !item.perm || permissions.includes(item.perm)
  )
  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex max-w-[1280px] flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3 sm:px-6">
        <Link
          to="/"
          aria-label={t("app.home")}
          className="rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Brand />
        </Link>
        <nav aria-label={t("nav.label")}>
          <ul className="flex items-center gap-1">
            {items.map((item) => (
              <li key={item.id}>
                <NavLink
                  to={item.path}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(pill, isActive && currentPill)
                  }
                >
                  {t(`nav.${item.id}`)}
                </NavLink>
              </li>
            ))}
            {manage.length > 0 && (
              <li>
                <DropdownMenu>
                  <DropdownMenuTrigger
                    className={cn(
                      pill,
                      "inline-flex items-center gap-1",
                      inManage && currentPill
                    )}
                  >
                    {t("nav.manage.label")}
                    <ChevronDownIcon aria-hidden="true" className="size-3.5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {manage.map((item) => (
                      <DropdownMenuItem key={item.id} asChild>
                        <Link to={item.path}>{t(`nav.manage.${item.id}`)}</Link>
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            )}
          </ul>
        </nav>
        <div className="order-last w-full md:order-none md:w-auto md:flex-1">
          <SearchBox />
        </div>
        <div className="ms-auto flex items-center gap-3 md:ms-0">
          {canWrite && (
            <Button asChild className="rounded-full shadow-primary">
              <Link to="/ideas/new">
                <PlusIcon data-icon="inline-start" />
                {t("nav.newIdea")}
              </Link>
            </Button>
          )}
          <NotificationBell />
          <UserMenu />
        </div>
      </div>
    </header>
  )
}
