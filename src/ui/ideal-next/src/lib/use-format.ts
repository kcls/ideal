import { useTranslation } from "react-i18next"
import { useMe } from "@/lib/me"
import { formatAgo, formatCount, formatDate, formatDateTime, formatDay } from "@/lib/format"

/**
 * Formatters in the interface's language and the organisation's time zone (me/get's,
 * which the API's dates use). Pages render only once me/get has answered, so the zone's
 * fallback is for the moment after sign-out.
 */
export function useFormat() {
  const { i18n } = useTranslation()
  const timeZone = useMe()?.time_zone ?? "UTC"
  const locale = i18n.resolvedLanguage ?? "en"
  return {
    ago: (iso: string, now: Date) => formatAgo(iso, now, locale, timeZone),
    dateTime: (iso: string) => formatDateTime(iso, locale, timeZone),
    date: (iso: string) => formatDate(iso, locale, timeZone),
    day: (day: string) => formatDay(day, locale),
    count: (n: number) => formatCount(n, locale),
  }
}
