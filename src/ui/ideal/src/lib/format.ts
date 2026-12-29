/**
 * Dates as people read them, in the organisation's time zone (me/get's
 * `time_zone`): the API's "today" and due dates use it, so a date shown
 * in the browser's own zone could disagree with them.
 */

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR
const WEEK = 7 * DAY

function yearIn(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en", { year: "numeric", timeZone }).format(
    date
  )
}

/**
 * How long ago, briefly ("5 min. ago", "yesterday") for the past week;
 * older, the date ("Mar 4", with the year when it isn't this one).
 */
export function formatAgo(
  iso: string,
  now: Date,
  locale: string,
  timeZone: string
): string {
  const date = new Date(iso)
  const elapsed = now.getTime() - date.getTime()
  const rtf = new Intl.RelativeTimeFormat(locale, {
    numeric: "auto",
    style: "short",
  })
  // A clock a little ahead of the server's still reads as "now".
  if (elapsed < MINUTE) return rtf.format(0, "second")
  if (elapsed < HOUR) return rtf.format(-Math.floor(elapsed / MINUTE), "minute")
  if (elapsed < DAY) return rtf.format(-Math.floor(elapsed / HOUR), "hour")
  if (elapsed < WEEK) return rtf.format(-Math.floor(elapsed / DAY), "day")
  const sameYear = yearIn(date, timeZone) === yearIn(now, timeZone)
  return new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    year: sameYear ? undefined : "numeric",
    timeZone,
  }).format(date)
}

/** A date, in the organisation's zone ("Nov 30, 2026"). */
export function formatDate(
  iso: string,
  locale: string,
  timeZone: string
): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone,
  }).format(new Date(iso))
}

/**
 * A calendar date the API sends without a time ("2026-12-04"): the same
 * day wherever it is read, so it is formatted in UTC, where it was made.
 */
export function formatDay(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`))
}

/** The full date and time, for a tooltip or a screen reader. */
export function formatDateTime(
  iso: string,
  locale: string,
  timeZone: string
): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(new Date(iso))
}

/** A weekday's name, 0 = Sunday ... 6 = Saturday, as settings count them. */
export function weekdayName(day: number, locale: string): string {
  // 1 January 2023 was a Sunday.
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(2023, 0, 1 + day)))
}

export function formatCount(n: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(n)
}
