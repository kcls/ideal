import { useTranslation } from "react-i18next"
import { FieldLegend, FieldSet } from "@/components/ui/field"
import { RadioGroup } from "@/components/ui/radio-group"
import { usePrefs, type Prefs, type TextSize } from "@/lib/prefs"
import { cn } from "@/lib/utils"
import { ChoiceCard } from "./choice"
import { useSavedStatus } from "./saved-status"
import { SettingsSection } from "./section"
import { SwitchRow } from "./switch-row"

const SIZES: { v: TextSize; cls: string }[] = [
  { v: "default", cls: "text-base" },
  { v: "large", cls: "text-lg" },
  { v: "larger", cls: "text-xl" },
]

export default function AccessibilitySettings() {
  const { t } = useTranslation("settings")
  const { prefs, update } = usePrefs()
  const { saved, markSaved } = useSavedStatus()
  const save = (patch: Partial<Prefs>) => {
    update(patch)
    markSaved()
  }
  return (
    <SettingsSection title={t("nav.accessibility")} description={t("deviceNote")} saved={saved}>
      <FieldSet>
        <FieldLegend variant="label">{t("a11y.textSize")}</FieldLegend>
        <RadioGroup value={prefs.textSize} onValueChange={(v) => save({ textSize: v as TextSize })} className="sm:grid-cols-3">
          {SIZES.map(({ v, cls }) => (
            <ChoiceCard
              key={v}
              id={`text-${v}`}
              value={v}
              title={t(`a11y.${v}`)}
              icon={
                <span aria-hidden="true" className={cn("w-8 shrink-0 self-center text-center font-bold", cls)}>
                  Aa
                </span>
              }
            />
          ))}
        </RadioGroup>
      </FieldSet>
      <div className="mt-6 divide-y border-t">
        <SwitchRow id="pref-motion" label={t("a11y.motion")} hint={t("a11y.motionHint")} checked={prefs.reduceMotion} onChange={(v) => save({ reduceMotion: v })} />
        <SwitchRow id="pref-underline" label={t("a11y.underline")} hint={t("a11y.underlineHint")} checked={prefs.underline} onChange={(v) => save({ underline: v })} />
      </div>
    </SettingsSection>
  )
}
