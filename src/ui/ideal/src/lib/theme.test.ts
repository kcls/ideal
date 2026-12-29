import { describe, expect, it } from "vitest"

import { isTheme, resolveTheme } from "./theme"

const device = (dark: boolean, moreContrast: boolean) => ({
  dark,
  moreContrast,
})

describe("resolveTheme", () => {
  it("keeps a theme chosen outright, whatever the device says", () => {
    expect(resolveTheme("light", device(true, true))).toBe("light")
    expect(resolveTheme("contrast", device(true, false))).toBe("contrast")
    expect(resolveTheme("dark", device(false, true))).toBe("dark")
  })

  it("follows the device's colour scheme and contrast setting", () => {
    expect(resolveTheme("system", device(false, false))).toBe("light")
    expect(resolveTheme("system", device(false, true))).toBe("contrast")
    expect(resolveTheme("system", device(true, false))).toBe("dark")
    // No dark high-contrast theme: dark wins.
    expect(resolveTheme("system", device(true, true))).toBe("dark")
  })
})

describe("isTheme", () => {
  it("accepts the four themes and nothing else", () => {
    for (const t of ["light", "contrast", "dark", "system"])
      expect(isTheme(t)).toBe(true)
    expect(isTheme("slate")).toBe(false)
    expect(isTheme(null)).toBe(false)
  })
})
