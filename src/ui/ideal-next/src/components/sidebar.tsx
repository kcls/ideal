import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, useMatch, useNavigate, useResolvedPath } from "react-router"
import { toast } from "sonner"
import {
  LightbulbIcon,
  ListIcon,
  LogOutIcon,
  PlusIcon,
  MenuIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SearchIcon,
  SettingsIcon,
  UserIcon,
} from "lucide-react"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Sheet, SheetContent, SheetDescription, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { frame } from "@/frame"
import { usePrefs, useShowSidebar } from "@/lib/prefs"
import { PERMS } from "@/lib/perms"
import { NotificationBell } from "@/odo/notification-bell"
import { usePerm } from "@/odo/permissions"
import { displayName, session, useUser } from "@/odo/session"
import { cn, initials } from "@/lib/utils"

/** The side bar's pages; one with `perm` shows only to those who hold it (at the root, as IdeaL's API checks). */
const NAV: { to: string; key: "ideas" | "myIdeas" | "newIdea"; end: boolean; Icon: typeof SettingsIcon; perm?: string }[] = [
  { to: "/", key: "ideas", end: true, Icon: ListIcon },
  { to: "/my-ideas", key: "myIdeas", end: false, Icon: UserIcon },
  { to: "/ideas/new", key: "newIdea", end: true, Icon: PlusIcon, perm: PERMS.IDEA_WRITE },
]

/** Tooltip only where the visible label is hidden. */
function Tip({ show = true, label, side = "bottom", children }: { show?: boolean; label: string; side?: "bottom" | "right"; children: ReactNode }) {
  if (!show) return <>{children}</>
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side={side}>{label}</TooltipContent>
    </Tooltip>
  )
}

/** The app's mark and name. Not a link on its own: the sign-in page shows it too. */
export function Brand() {
  const { t } = useTranslation("common")
  return (
    <span className="flex min-w-0 items-center gap-2.5 font-bold">
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-sidebar-primary text-sidebar-primary-foreground">
        <LightbulbIcon className="size-[18px]" aria-hidden="true" />
      </span>
      <span className="truncate">{t("appName")}</span>
    </span>
  )
}

function Logo() {
  return (
    <Link to="/" className="flex min-w-0 rounded-md">
      <Brand />
    </Link>
  )
}

function Account() {
  const { t } = useTranslation("nav")
  const user = useUser()
  const name = displayName(user)
  const shown = initials(name)
  return (
    <DropdownMenu>
      <Tip label={name}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="rounded-full" aria-label={t("account", { initials: shown, name })}>
            <Avatar className="size-8">
              <AvatarFallback className="bg-primary text-xs font-bold text-primary-foreground">{shown}</AvatarFallback>
            </Avatar>
          </Button>
        </DropdownMenuTrigger>
      </Tip>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate font-semibold">{name}</p>
          {name !== user.email && <p className="truncate text-sm text-muted-foreground">{user.email}</p>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={async () => {
            // Ends the session even if odo-auth can't be reached; main.tsx then opens the sign-in page.
            await session.logout()
            toast.info(t("signedOutTitle"), { description: t("signedOutBody") })
          }}
        >
          <LogOutIcon aria-hidden="true" />
          {t("signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * Computes the active state itself (instead of NavLink's className function) so the link
 * can sit inside a Radix Slot (TooltipTrigger asChild), which only merges string classNames.
 */
function NavItem({ to, end, Icon, label, collapsed, onNavigate }: { to: string; end: boolean; Icon: typeof SettingsIcon; label: string; collapsed: boolean; onNavigate?: () => void }) {
  const resolved = useResolvedPath(to)
  const isActive = !!useMatch({ path: resolved.pathname, end })
  return (
    <Tip show={collapsed} label={label} side="right">
      <Link
        to={to}
        onClick={onNavigate}
        aria-current={isActive ? "page" : undefined}
        className={cn(
          "relative flex h-9 items-center gap-2.5 rounded-md text-sm font-medium text-muted-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
          collapsed ? "justify-center px-0" : "px-3",
          isActive &&
            "bg-sidebar-accent font-semibold text-sidebar-accent-foreground before:absolute before:inset-y-1.5 before:start-0 before:w-0.5 before:rounded-full before:bg-sidebar-primary",
        )}
      >
        <Icon className="size-4 shrink-0" aria-hidden="true" />
        <span className={cn(collapsed && "sr-only")}>{label}</span>
      </Link>
    </Tip>
  )
}

/** The release tag on image builds, else package.json's version; beside the app name in the top bar. */
export function AppVersion() {
  const { t } = useTranslation("common")
  return <span className={cn("hidden shrink-0 text-xs text-muted-foreground tabular-nums", frame.globalSearch ? "lg:inline" : "sm:inline")}>{t("version", { version: __APP_VERSION__ })}</span>
}

function CollapseToggle({ collapsed }: { collapsed: boolean }) {
  const { t } = useTranslation("nav")
  const { update } = usePrefs()
  const label = collapsed ? t("expand") : t("collapse")
  const Icon = collapsed ? PanelLeftOpenIcon : PanelLeftCloseIcon
  return (
    <Tip show={collapsed} label={label} side="right">
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        aria-expanded={!collapsed}
        aria-controls="app-sidebar"
        onClick={() => update({ sidebarCollapsed: !collapsed })}
      >
        <Icon className="rtl:rotate-180" aria-hidden="true" />
      </Button>
    </Tip>
  )
}

/** A NAV entry, or nothing while its permission isn't known to be held. */
function NavEntry({ item: { key, perm, ...item }, collapsed, onNavigate }: { item: (typeof NAV)[number]; collapsed: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation("nav")
  const allowed = usePerm(perm ?? "", perm ? "root" : undefined)
  if (perm && !allowed) return null
  return (
    <li>
      <NavItem {...item} label={t(key)} collapsed={collapsed} onNavigate={onNavigate} />
    </li>
  )
}

function NavList({ collapsed = false, onNavigate }: { collapsed?: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation("nav")
  return (
    <nav aria-label={t("primary")}>
      <ul className="flex flex-col gap-0.5">
        {NAV.map((item) => (
          <NavEntry key={item.to} item={item} collapsed={collapsed} onNavigate={onNavigate} />
        ))}
      </ul>
    </nav>
  )
}

/** Below 768 px the side bar is hidden; this menu button opens it as a sheet. */
function MobileMenu() {
  const { t, i18n } = useTranslation(["nav", "common"])
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label={t("menu")}>
          <MenuIcon className="size-5" aria-hidden="true" />
        </Button>
      </SheetTrigger>
      <SheetContent side={i18n.dir() === "rtl" ? "right" : "left"} data-sidebar="sidebar" className="w-72 bg-sidebar p-3 pt-14 text-sidebar-foreground">
        <SheetTitle className="sr-only">{t("common:appName")}</SheetTitle>
        <SheetDescription className="sr-only">{t("primary")}</SheetDescription>
        <NavList onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  )
}

/**
 * Global search in the top bar: Enter runs the feed's full-text search, with the feed's
 * filters cleared. Hidden below 768 px.
 */
function GlobalSearch() {
  const { t } = useTranslation("nav")
  const navigate = useNavigate()
  const [q, setQ] = useState("")
  return (
    <form
      role="search"
      aria-label={t("search.label")}
      className="relative w-full"
      onSubmit={(e) => {
        e.preventDefault()
        const term = q.trim()
        navigate(term ? `/?q=${encodeURIComponent(term)}` : "/")
      }}
    >
      <label htmlFor="global-search" className="sr-only">
        {t("search.label")}
      </label>
      <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      <Input
        id="global-search"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={t("search.placeholder")}
        autoComplete="off"
        className="h-8 bg-background ps-9 [&::-webkit-search-cancel-button]:hidden"
      />
    </form>
  )
}

/** The app's main action, in the top bar's centre column when the app has no side bar. */
function GlobalAction() {
  const { t } = useTranslation("nav")
  const allowed = usePerm(PERMS.IDEA_WRITE, "root")
  if (!allowed) return null
  return (
    <Button asChild size="sm" className="shrink-0">
      <Link to="/ideas/new">{t("globalAction.label")}</Link>
    </Button>
  )
}

export function TopBar() {
  const { t } = useTranslation("nav")
  const showSidebar = useShowSidebar()
  return (
    <header data-sidebar="sidebar" className="sticky top-0 z-40 bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center gap-1 px-2 sm:gap-2 sm:px-3 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)_minmax(0,1fr)] md:gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,32rem)_minmax(0,1fr)]">
        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
          <MobileMenu />
          <div className="flex min-w-0 items-center gap-2 ps-1">
            <Logo />
            <AppVersion />
          </div>
        </div>
        {/* Centre column: optional global search, then the global action when there is no side bar. */}
        <div className="hidden min-w-0 items-center gap-2 md:flex">
          {frame.globalSearch && <GlobalSearch />}
          {!showSidebar && <GlobalAction />}
        </div>
        <div className="ms-auto flex items-center justify-end gap-1 sm:gap-1.5">
          <NotificationBell source={frame.notificationSource} />
          <Tip label={t("settings")}>
            <Button asChild variant="ghost" size="icon">
              <Link to="/settings/display" aria-label={t("settings")}>
                <SettingsIcon aria-hidden="true" />
              </Link>
            </Button>
          </Tip>
          <Account />
        </div>
      </div>
    </header>
  )
}

export function Sidebar() {
  const { prefs } = usePrefs()
  const collapsed = prefs.sidebarCollapsed
  return (
    <aside
      id="app-sidebar"
      data-sidebar="sidebar"
      className="hidden bg-sidebar text-sidebar-foreground md:sticky md:top-14 md:flex md:h-[calc(100svh-3.5rem)] md:flex-col md:self-start md:overflow-y-auto"
    >
      <div className={cn("flex flex-1 flex-col gap-4 pb-3", collapsed ? "items-stretch px-2" : "px-3")}>
        <NavList collapsed={collapsed} />
        <div className={cn("mt-auto flex items-center gap-2 border-t border-sidebar-border pt-3", collapsed ? "justify-center" : "justify-start")}>
          <CollapseToggle collapsed={collapsed} />
        </div>
      </div>
    </aside>
  )
}
