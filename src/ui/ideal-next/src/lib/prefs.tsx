import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react"
import { storage } from "@/odo/storage"
import { frame } from "@/frame"

export type Theme = "system" | "light" | "dark"
export type Density = "comfortable" | "compact"
export type TextSize = "default" | "large" | "larger"

export interface Prefs {
  theme: Theme
  density: Density
  textSize: TextSize
  reduceMotion: boolean
  /** Desktop side bar shrunk to an icon rail. Saved on this device. */
  sidebarCollapsed: boolean
  underline: boolean
}

export const PREFS_KEY = "ideal-next:prefs"

export function defaultPrefs(): Prefs {
  return {
    theme: "system",
    density: "comfortable",
    textSize: "default",
    reduceMotion: false,
    sidebarCollapsed: false,
    underline: false,
  }
}

function load(): Prefs {
  const d = defaultPrefs()
  const s = storage.get<Partial<Prefs>>(PREFS_KEY) ?? {}
  return { ...d, ...s }
}

interface PrefsContextValue {
  prefs: Prefs
  resolvedTheme: "light" | "dark"
  update: (patch: Partial<Prefs>) => void
  reset: () => void
}

const PrefsContext = createContext<PrefsContextValue | null>(null)

function useSystemDark() {
  const [dark, setDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches)
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)")
    const on = () => setDark(mq.matches)
    mq.addEventListener("change", on)
    return () => mq.removeEventListener("change", on)
  }, [])
  return dark
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(load)
  const systemDark = useSystemDark()
  const resolvedTheme = prefs.theme === "system" ? (systemDark ? "dark" : "light") : prefs.theme

  useEffect(() => {
    const r = document.documentElement
    r.classList.toggle("dark", resolvedTheme === "dark")
    r.dataset.density = prefs.density
    r.dataset.text = prefs.textSize
    if (prefs.reduceMotion) r.dataset.motion = "reduce"
    else delete r.dataset.motion
    if (prefs.underline) r.dataset.underline = "always"
    else delete r.dataset.underline
  }, [prefs, resolvedTheme])

  const update = useCallback((patch: Partial<Prefs>) => {
    setPrefs((p) => {
      const next = { ...p, ...patch }
      storage.set(PREFS_KEY, next)
      return next
    })
  }, [])

  const reset = useCallback(() => {
    const d = defaultPrefs()
    storage.set(PREFS_KEY, d)
    setPrefs(d)
  }, [])

  const value = useMemo(() => ({ prefs, resolvedTheme, update, reset }), [prefs, resolvedTheme, update, reset])
  return <PrefsContext.Provider value={value}>{children}</PrefsContext.Provider>
}

export function usePrefs() {
  const ctx = useContext(PrefsContext)
  if (!ctx) throw new Error("usePrefs must be used inside PrefsProvider")
  return ctx
}

/** Whether the side bar shows: the app's frame (src/frame.ts). */
export function useShowSidebar() {
  return frame.sidebar
}
