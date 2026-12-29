import { useState } from "react"
import { useTranslation } from "react-i18next"
import { api } from "@/api/ideal"
import { useMe, me } from "@/lib/me"
import { useSavedStatus } from "./saved-status"
import { SettingsSection } from "./section"
import { SwitchRow } from "./switch-row"

/**
 * IdeaL's one notification setting: email as well as the bell. It's kept by IdeaL's
 * API (me/preferences), not on the device, so it follows the person everywhere.
 */
export default function NotificationSettings() {
  const { t } = useTranslation("settings")
  const current = useMe()
  const { saved, markSaved } = useSavedStatus()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState(false)

  const change = async (on: boolean) => {
    if (!current) return
    setPending(true)
    setError(false)
    try {
      me.setPreferences(await api.updatePreferences({ ...current.preferences, email_notifications: on }))
      markSaved()
    } catch {
      setError(true)
    } finally {
      setPending(false)
    }
  }

  return (
    <SettingsSection title={t("nav.notifications")} description={t("notifications.description")} saved={saved}>
      <div className="-my-4">
        <SwitchRow
          id="notify-email"
          label={t("notifications.email")}
          hint={t("notifications.emailHint")}
          checked={current?.preferences.email_notifications ?? false}
          disabled={!current || pending}
          onChange={(on) => void change(on)}
        />
      </div>
      {error && (
        <p role="alert" className="mt-4 text-sm text-destructive-text">
          {t("notifications.saveFailed")}
        </p>
      )}
    </SettingsSection>
  )
}
