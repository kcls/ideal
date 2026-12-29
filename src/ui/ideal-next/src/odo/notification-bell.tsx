import { useCallback, useEffect, useMemo, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router"
import { BellIcon, CheckCheckIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { appLink, odoNotify, timeAgo, type Inbox, type InboxItem } from "@/odo/odo-notify"
import { cn } from "@/lib/utils"

/** How often the bell checks for new notifications while the page is visible. */
const REFRESH_MS = 60_000

/**
 * The top bar's bell: the user's odo-notify inbox (odo-notify.ts). `source` is the app's
 * source_service, so the bell shows only the app's own notifications and "Mark all as
 * read" leaves other apps' alone; null shows every app's. Choosing a notification marks
 * it read and goes where it points, inside the app only.
 */
export function NotificationBell({ source }: { source: string | null }) {
  const { t, i18n } = useTranslation("odo")
  const [loaded, setLoaded] = useState<{ inbox: Inbox; at: Date } | null>(null)
  const [failed, setFailed] = useState(false)
  const rtf = useMemo(() => new Intl.RelativeTimeFormat(i18n.language, { numeric: "auto" }), [i18n.language])

  const load = useCallback(
    () =>
      odoNotify.inbox(source).then(
        (inbox) => {
          setLoaded({ inbox, at: new Date() })
          setFailed(false)
        },
        () => setFailed(true),
      ),
    [source],
  )

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load()
    }, REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [load])

  const unread = loaded?.inbox.unread_count ?? 0
  const items = loaded?.inbox.notifications ?? []
  const label = unread ? t("notifications.labelUnread", { count: unread }) : t("notifications.label")

  function choose(n: InboxItem) {
    if (!n.is_read) odoNotify.markRead(n.delivery_id).then(load, () => {})
  }

  return (
    <DropdownMenu onOpenChange={(open) => open && void load()}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative" aria-label={label}>
              <BellIcon aria-hidden="true" />
              {unread > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute end-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] leading-none font-bold text-primary-foreground"
                >
                  {unread > 9 ? "9+" : unread}
                </span>
              )}
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent side="bottom">{t("notifications.label")}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuLabel>{t("notifications.title")}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {failed && !loaded ? (
          <p role="alert" className="px-2 py-4 text-center text-sm text-destructive-text">
            {t("notifications.failed")}
          </p>
        ) : !loaded ? (
          <p className="px-2 py-4 text-center text-sm text-muted-foreground">{t("notifications.loading")}</p>
        ) : items.length === 0 ? (
          <p className="px-2 py-4 text-center text-sm text-muted-foreground">{t("notifications.none")}</p>
        ) : (
          <div className="max-h-96 overflow-y-auto">
            {items.map((n) => {
              const to = appLink(n.action_url)
              const content = (
                <>
                  <span aria-hidden="true" className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.is_read ? "bg-transparent" : "bg-primary")} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block text-sm", !n.is_read && "font-semibold")}>{n.title}</span>
                    {n.body && <span className="line-clamp-2 block text-xs text-muted-foreground">{n.body}</span>}
                    <span className="block text-xs text-muted-foreground">
                      <time dateTime={n.created_at}>{timeAgo(n.created_at, loaded.at, rtf)}</time>
                      {!n.is_read && <span className="sr-only">, {t("notifications.unread")}</span>}
                    </span>
                  </span>
                </>
              )
              return to ? (
                <DropdownMenuItem key={n.delivery_id} asChild onSelect={() => choose(n)}>
                  <Link to={to} className="flex items-start gap-2.5 py-2">
                    {content}
                  </Link>
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem key={n.delivery_id} className="flex items-start gap-2.5 py-2" onSelect={() => choose(n)}>
                  {content}
                </DropdownMenuItem>
              )
            })}
          </div>
        )}
        {unread > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => odoNotify.markAllRead(source).then(load, () => toast.error(t("notifications.markAllFailed")))}>
              <CheckCheckIcon aria-hidden="true" />
              {t("notifications.markAllRead")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
