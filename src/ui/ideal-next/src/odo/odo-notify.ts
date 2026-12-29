import type { components } from "@/odo/api/odo-notify"
import { odoPost } from "@/odo/odo-api"

/**
 * A small client for the signed-in user's odo-notify inbox (in-app notifications),
 * typed from odo's published spec (src/odo/api, scripts/generate-odo-types.sh).
 *
 * Each call takes the app's `source`: the `source_service` its API sends notifications
 * with. The list, its counts and "mark all read" then cover only that app's, so another
 * app's stay in its own bell. Null covers every app's.
 */

type Schemas = components["schemas"]
export type InboxItem = Schemas["NotificationItem"]
export type Inbox = Schemas["ListResponse"]

/**
 * The body of inbox/mark-read and inbox/dismiss, as odo-notify's inbox.rs reads it. The
 * spec has `{ id }` for it: delivery_admin.rs's request has the same schema name, and
 * the spec keeps that one.
 */
interface InboxDeliveryRequest {
  delivery_id: number
}

const BASE = "/api/v1/odo/notify/inbox"

export const odoNotify = {
  /** The newest notifications, with the unread count. */
  inbox(source: string | null, limit = 20): Promise<Inbox> {
    const body: Schemas["ListRequest"] = { limit, offset: 0, source_service: source }
    return odoPost<Inbox>(`${BASE}/list`, body)
  },

  async markRead(deliveryId: number): Promise<void> {
    const body: InboxDeliveryRequest = { delivery_id: deliveryId }
    await odoPost<Schemas["SuccessResponse"]>(`${BASE}/mark-read`, body)
  },

  async markAllRead(source: string | null): Promise<void> {
    const body: Schemas["InboxScopeRequest"] = { source_service: source }
    await odoPost<Schemas["SuccessResponse"]>(`${BASE}/mark-all-read`, body)
  },
}

/**
 * Where a notification leads inside the app: its action_url when that is a path in the
 * app ("/ideas/12"). Anything else (a full address, "//host", "/\host") leads nowhere, so
 * a notification can't send someone off-site.
 */
export function appLink(url: string | null | undefined): string | null {
  if (!url || !url.startsWith("/") || url.startsWith("//") || url.startsWith("/\\")) return null
  return url
}

/** "5 minutes ago", "yesterday": how long before `now` a notification came. */
export function timeAgo(iso: string, now: Date, rtf: Intl.RelativeTimeFormat): string {
  const minutes = Math.round((now.getTime() - new Date(iso).getTime()) / 60_000)
  if (minutes < 60) return rtf.format(-Math.max(minutes, 0), "minute")
  if (minutes < 60 * 24) return rtf.format(-Math.round(minutes / 60), "hour")
  return rtf.format(-Math.round(minutes / (60 * 24)), "day")
}
