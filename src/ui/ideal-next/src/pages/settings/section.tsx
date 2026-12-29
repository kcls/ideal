import type { ReactNode } from "react"
import { Card } from "@/components/ui/card"
import { SavedStatus, type SavedState } from "./saved-status"

/** One settings card. Pass `saved` (from useSavedStatus) to show "Saved" beside the title after each change. */
export function SettingsSection({ title, description, children, saved }: { title: string; description?: string; children: ReactNode; saved?: SavedState }) {
  return (
    <Card className="gap-0 p-0">
      <div className="border-b px-5 py-4 sm:px-6">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-bold">{title}</h2>
          {saved && <SavedStatus {...saved} />}
        </div>
        {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      </div>
      <div className="p-5 sm:p-6">{children}</div>
    </Card>
  )
}
