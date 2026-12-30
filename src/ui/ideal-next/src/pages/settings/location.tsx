import { useRef, useState } from "react"
import { useTranslation } from "react-i18next"
import { useLoaderData } from "react-router"
import { CircleAlertIcon } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { LocationPicker } from "@/odo/location-picker"
import { locationOptions, odoOrg } from "@/odo/odo-org"
import { session, useWorkingLocation } from "@/odo/session"
import { useSavedStatus } from "./saved-status"
import { SettingsSection } from "./section"

/** The org tree as choices; null when odo-org can't provide it, which the page reports in place. */
export async function loader() {
  try {
    return { options: locationOptions(await odoOrg.tree()) }
  } catch {
    return { options: null }
  }
}

/** Working location: the session's, which odo's services read. Set automatically; staff change it here. */
export default function LocationSettings() {
  const { t } = useTranslation("settings")
  const { options } = useLoaderData<typeof loader>()
  const location = useWorkingLocation()
  // The choice shows at once; the session follows when odo-auth confirms it. The field
  // stays enabled meanwhile, so focus stays on it, and only the latest choice reports.
  const [pending, setPending] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const latest = useRef(0)
  const { saved, markSaved } = useSavedStatus()

  async function choose(orgUnit: string) {
    if (orgUnit === (pending ?? location)) return
    const attempt = ++latest.current
    setPending(orgUnit)
    setFailed(false)
    try {
      await session.setWorkingLocation(orgUnit)
      if (attempt === latest.current) markSaved()
    } catch {
      if (attempt === latest.current) setFailed(true)
    } finally {
      if (attempt === latest.current) setPending(null)
    }
  }

  return (
    <SettingsSection title={t("nav.location")} description={t("location.note")} saved={saved}>
      {!options && (
        <Alert variant="destructive" className="mb-4">
          <CircleAlertIcon />
          <AlertDescription>{t("location.unavailable")}</AlertDescription>
        </Alert>
      )}
      <Field data-invalid={failed || undefined}>
        <FieldLabel htmlFor="work-location">{t("location.label")}</FieldLabel>
        <LocationPicker
          id="work-location"
          className="w-full sm:w-80"
          options={options ?? []}
          value={pending ?? location}
          onValueChange={choose}
          disabled={!options}
          invalid={failed}
          aria-describedby={failed ? "work-location-error work-location-hint" : "work-location-hint"}
        />
        {failed && <FieldError id="work-location-error">{t("location.switchFailed")}</FieldError>}
        <FieldDescription id="work-location-hint">{t("location.hint")}</FieldDescription>
      </Field>
    </SettingsSection>
  )
}
