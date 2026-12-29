import * as React from "react"

/**
 * Light, high contrast, dark, or the device's setting, kept per browser
 * (the prototype stored it on the account; IdeaL's preferences hold only
 * what the server acts on). Each theme but light is a class on <html>
 * (index.css).
 */
export const THEMES = ["light", "contrast", "dark", "system"] as const
export type Theme = (typeof THEMES)[number]
export type ResolvedTheme = Exclude<Theme, "system">

const STORAGE_KEY = "ideal.theme"
const DARK_QUERY = "(prefers-color-scheme: dark)"
const MORE_CONTRAST_QUERY = "(prefers-contrast: more)"

export function isTheme(value: string | null): value is Theme {
  return value !== null && (THEMES as readonly string[]).includes(value)
}

function storedTheme(): Theme {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return isTheme(value) ? value : "system"
  } catch {
    // Storage can be blocked; the system setting still applies.
    return "system"
  }
}

/** What the device asks for. */
export type DevicePreference = { dark: boolean; moreContrast: boolean }

/**
 * The theme to show. The device's choice follows its colour scheme and,
 * when that is light, its "increase contrast" setting; there is no dark
 * high-contrast theme, so dark wins when it asks for both.
 */
export function resolveTheme(
  theme: Theme,
  device: DevicePreference
): ResolvedTheme {
  if (theme !== "system") return theme
  if (device.dark) return "dark"
  return device.moreContrast ? "contrast" : "light"
}

function devicePreference(): DevicePreference {
  return {
    dark: window.matchMedia(DARK_QUERY).matches,
    moreContrast: window.matchMedia(MORE_CONTRAST_QUERY).matches,
  }
}

function applyTheme(theme: Theme): ResolvedTheme {
  const resolved = resolveTheme(theme, devicePreference())
  const root = document.documentElement.classList
  root.toggle("dark", resolved === "dark")
  root.toggle("contrast", resolved === "contrast")
  return resolved
}

/** For main.tsx, before the first paint. */
export function applyStoredTheme() {
  applyTheme(storedTheme())
}

type ThemeState = {
  theme: Theme
  resolved: ResolvedTheme
  setTheme: (theme: Theme) => void
}

const ThemeContext = React.createContext<ThemeState | undefined>(undefined)

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = React.useState<Theme>(storedTheme)
  // main.tsx has applied it already; this only reads the result.
  const [resolved, setResolved] = React.useState<ResolvedTheme>(() =>
    resolveTheme(theme, devicePreference())
  )

  const setTheme = React.useCallback((next: Theme) => {
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Applies for this visit only.
    }
    setThemeState(next)
    setResolved(applyTheme(next))
  }, [])

  // Follow the device while it decides, and other tabs' choices.
  React.useEffect(() => {
    const queries = [DARK_QUERY, MORE_CONTRAST_QUERY].map((q) =>
      window.matchMedia(q)
    )
    const onDeviceChange = () => {
      if (theme === "system") setResolved(applyTheme("system"))
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return
      const next = isTheme(event.newValue) ? event.newValue : "system"
      setThemeState(next)
      setResolved(applyTheme(next))
    }
    for (const media of queries)
      media.addEventListener("change", onDeviceChange)
    window.addEventListener("storage", onStorage)
    return () => {
      for (const media of queries)
        media.removeEventListener("change", onDeviceChange)
      window.removeEventListener("storage", onStorage)
    }
  }, [theme])

  const value = React.useMemo(
    () => ({ theme, resolved, setTheme }),
    [theme, resolved, setTheme]
  )
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
}

export function useTheme(): ThemeState {
  const context = React.useContext(ThemeContext)
  if (!context) throw new Error("useTheme must be used within a ThemeProvider")
  return context
}
