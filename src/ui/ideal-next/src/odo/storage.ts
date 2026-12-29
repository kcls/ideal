// Browser storage can be blocked or full; every access is guarded.
type Kind = "local" | "session"

function backend(kind: Kind): Storage | null {
  try {
    return kind === "session" ? window.sessionStorage : window.localStorage
  } catch {
    return null
  }
}

export const storage = {
  get<T>(key: string, kind: Kind = "local"): T | null {
    try {
      const v = backend(kind)?.getItem(key)
      return v ? (JSON.parse(v) as T) : null
    } catch {
      return null
    }
  },
  set(key: string, value: unknown, kind: Kind = "local") {
    try {
      backend(kind)?.setItem(key, JSON.stringify(value))
    } catch {
      /* ignore */
    }
  },
  remove(key: string, kind: Kind = "local") {
    try {
      backend(kind)?.removeItem(key)
    } catch {
      /* ignore */
    }
  },
}
