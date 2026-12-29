import { useCallback, useEffect, useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { CheckIcon } from "lucide-react"
import { cn } from "@/lib/utils"

/** How long "Saved" stays up after the latest change. */
const SHOWN_MS = 2000

export interface SavedState {
  /** Changes stored so far; each one is a fresh status for screen readers. */
  count: number
  shown: boolean
}

/** For a settings section that stores each change as it's made: call `markSaved` once it's stored. */
export function useSavedStatus() {
  const [saved, setSaved] = useState<SavedState>({ count: 0, shown: false })
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])
  const markSaved = useCallback(() => {
    setSaved((s) => ({ count: s.count + 1, shown: true }))
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setSaved((s) => ({ ...s, shown: false })), SHOWN_MS)
  }, [])
  return { saved, markSaved }
}

/**
 * A brief "Saved" that fades in and out, in place of a toast. The live region stays
 * mounted so it's announced; each save renders a new node (keyed by count), so a second
 * save is announced too, and a faded one is hidden from screen readers.
 */
export function SavedStatus({ count, shown }: SavedState) {
  const { t } = useTranslation("settings")
  return (
    <span role="status" className={cn("text-sm text-muted-foreground transition-opacity duration-300", shown ? "opacity-100" : "opacity-0")}>
      {count > 0 && (
        <span key={count} aria-hidden={!shown || undefined} className="inline-flex items-center gap-1">
          <CheckIcon className="size-4 text-success" aria-hidden="true" />
          {t("saved")}
        </span>
      )}
    </span>
  )
}
