/**
 * IdeaL's notifications in the caller's odo-notify inbox: only those
 * IdeaL sent (`source_service`), so another app's stay in its own bell
 * and marking all read here leaves them alone.
 */
import { apiPost } from "@/api/client"

/** notify.rs SOURCE_SERVICE. */
const SOURCE = "ideal"

export type Notification = {
  delivery_id: number
  title: string
  body: string | null
  /** An app path such as "/ideas/12"; null when there is nowhere to go. */
  action_url: string | null
  is_read: boolean
  created_at: string
}

export type Inbox = {
  notifications: Notification[]
  total: number
  unread_count: number
}

const notify = <T>(path: string, body: unknown) =>
  apiPost<T>(`/api/v1/odo/notify/inbox/${path}`, body)

export const inbox = {
  list: (limit = 20) =>
    notify<Inbox>("list", { limit, offset: 0, source_service: SOURCE }),
  markRead: (deliveryId: number) =>
    notify<{ success: boolean }>("mark-read", { delivery_id: deliveryId }),
  markAllRead: () =>
    notify<{ success: boolean }>("mark-all-read", { source_service: SOURCE }),
}

/**
 * Where a notification leads inside the app: its action_url when that is
 * an app path. Anything else (a full address, "//host") leads nowhere,
 * so a notification can't send someone off-site.
 */
export function appLink(url: string | null): string | null {
  if (
    !url ||
    !url.startsWith("/") ||
    url.startsWith("//") ||
    url.startsWith("/\\")
  )
    return null
  return url
}
