import { describe, expect, it } from "vitest"

import {
  formatAgo,
  formatDate,
  formatDateTime,
  formatDay,
  weekdayName,
} from "./format"

const PACIFIC = "America/Los_Angeles"
const now = new Date("2026-11-30T20:00:00Z")
const ago = (iso: string) => formatAgo(iso, now, "en", PACIFIC)

describe("formatAgo", () => {
  it("reads recent times relative to now", () => {
    expect(ago("2026-11-30T19:59:30Z")).toBe("now")
    expect(ago("2026-11-30T19:55:00Z")).toBe("5 min. ago")
    expect(ago("2026-11-30T17:00:00Z")).toBe("3 hr. ago")
    expect(ago("2026-11-29T19:00:00Z")).toBe("yesterday")
    expect(ago("2026-11-26T20:00:00Z")).toBe("4 days ago")
  })

  it("treats a time slightly ahead as now", () => {
    expect(ago("2026-11-30T20:00:05Z")).toBe("now")
  })

  it("dates older times in the organisation's zone", () => {
    // 03:00 UTC on the 2nd is still the 1st in Pacific time.
    expect(ago("2026-11-02T03:00:00Z")).toBe("Nov 1")
    expect(ago("2025-12-25T20:00:00Z")).toBe("Dec 25, 2025")
  })
})

describe("formatDate and formatDay", () => {
  it("dates an instant in the organisation's zone", () => {
    expect(formatDate("2026-11-02T03:00:00Z", "en", PACIFIC)).toBe(
      "Nov 1, 2026"
    )
  })

  it("keeps a calendar date's day wherever it is read", () => {
    expect(formatDay("2026-12-04", "en")).toBe("Dec 4, 2026")
  })
})

describe("formatDateTime", () => {
  it("shows the organisation's local time", () => {
    expect(formatDateTime("2026-11-02T03:00:00Z", "en", PACIFIC)).toBe(
      "Nov 1, 2026, 7:00 PM"
    )
  })
})

describe("weekdayName", () => {
  it("counts from Sunday, as the settings do", () => {
    expect(weekdayName(0, "en")).toBe("Sunday")
    expect(weekdayName(1, "en")).toBe("Monday")
    expect(weekdayName(6, "en")).toBe("Saturday")
  })
})
