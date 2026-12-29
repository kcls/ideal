import { cn } from "cn"
import { BellIcon } from "lucide-react"
import { useCallback, useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router"
import { toast } from "sonner"

import { describeError } from "@/api/errors"
import { appLink, inbox, type Inbox, type Notification } from "@/api/notify"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useFormat } from "@/hooks/use-format"

/** The prototype polled every 30 seconds; a minute is plenty for ideas. */
const REFRESH_MS = 60_000

type Loaded = { inbox: Inbox; at: Date }

/**
 * The top bar's bell: IdeaL's notifications in the caller's odo-notify
 * inbox (api/notify.ts). Opening one marks it read and goes where it
 * points; "Mark all read" leaves other apps' notifications alone.
 */
export function NotificationBell() {
  const { t } = useTranslation()
  const format = useFormat()
  const navigate = useNavigate()
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failed, setFailed] = useState(false)
  const [open, setOpen] = useState(false)

  const load = useCallback(
    () =>
      inbox.list().then(
        (i) => {
          setLoaded({ inbox: i, at: new Date() })
          setFailed(false)
        },
        (e) => {
          console.error("Notifications:", e)
          setFailed(true)
        }
      ),
    []
  )

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), REFRESH_MS)
    return () => window.clearInterval(timer)
  }, [load])

  const unread = loaded?.inbox.unread_count ?? 0
  const items = loaded?.inbox.notifications ?? []

  const openItem = (n: Notification) => {
    setOpen(false)
    if (!n.is_read)
      inbox.markRead(n.delivery_id).then(load, (e) => console.error(e))
    const to = appLink(n.action_url)
    if (to) navigate(to)
  }

  const markAll = () =>
    inbox.markAllRead().then(load, (e) => toast.error(describeError(e)))

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) void load()
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon-lg"
          className="relative rounded-full"
          aria-label={t("notifications.label", { count: unread })}
        >
          <BellIcon />
          {unread > 0 && (
            <span
              aria-hidden="true"
              className="absolute -end-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white dark:text-background"
            >
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[340px] max-w-[90vw] p-0">
        <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
          <h2 className="text-sm font-bold">{t("notifications.title")}</h2>
          <Button
            variant="ghost"
            size="xs"
            disabled={unread === 0}
            onClick={() => void markAll()}
          >
            {t("notifications.markAllRead")}
          </Button>
        </div>
        {failed && !loaded ? (
          <p
            role="alert"
            className="px-4 py-6 text-center text-sm text-destructive"
          >
            {t("notifications.failed")}
          </p>
        ) : items.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">
            {t("notifications.none")}
          </p>
        ) : (
          <ul className="max-h-96 overflow-y-auto">
            {items.map((n) => (
              <li key={n.delivery_id} className="border-b last:border-b-0">
                <button
                  type="button"
                  onClick={() => openItem(n)}
                  className={cn(
                    "flex w-full gap-2.5 px-4 py-2.5 text-start outline-none hover:bg-muted focus-visible:bg-muted",
                    !n.is_read && "bg-accent/60"
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-1.5 size-2 shrink-0 rounded-full",
                      n.is_read ? "bg-transparent" : "bg-primary"
                    )}
                  />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    {!n.is_read && (
                      <span className="sr-only">
                        {t("notifications.unread")},{" "}
                      </span>
                    )}
                    <span className={cn("text-sm", !n.is_read && "font-bold")}>
                      {n.title}
                    </span>
                    {n.body && (
                      <span className="line-clamp-2 text-xs text-muted-foreground">
                        {n.body}
                      </span>
                    )}
                    {loaded && (
                      <time
                        dateTime={n.created_at}
                        className="text-xs text-muted-foreground"
                      >
                        {format.ago(n.created_at, loaded.at)}
                      </time>
                    )}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  )
}
