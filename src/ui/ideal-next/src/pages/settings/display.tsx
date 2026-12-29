import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button, buttonVariants } from "@/components/ui/button"
import { FieldLegend, FieldSet } from "@/components/ui/field"
import { RadioGroup } from "@/components/ui/radio-group"
import { usePrefs, type Density, type Prefs, type Theme } from "@/lib/prefs"
import { ChoiceCard } from "./choice"
import { useSavedStatus } from "./saved-status"
import { SettingsSection } from "./section"

export default function DisplaySettings() {
  const { t } = useTranslation(["settings", "common"])
  const { prefs, update, reset } = usePrefs()
  const { saved, markSaved } = useSavedStatus()
  const save = (patch: Partial<Prefs>) => {
    update(patch)
    markSaved()
  }
  const themes = [
    { v: "system", Icon: MonitorIcon },
    { v: "light", Icon: SunIcon },
    { v: "dark", Icon: MoonIcon },
  ] as const
  return (
    <div className="space-y-6">
      <SettingsSection title={t("nav.display")} description={t("deviceNote")} saved={saved}>
        <div className="space-y-8">
          <FieldSet>
            <FieldLegend variant="label">{t("display.theme")}</FieldLegend>
            <RadioGroup value={prefs.theme} onValueChange={(v) => save({ theme: v as Theme })} className="sm:grid-cols-3">
              {themes.map(({ v, Icon }) => (
                <ChoiceCard
                  key={v}
                  id={`theme-${v}`}
                  value={v}
                  title={t(`display.themes.${v}`)}
                  description={t(`display.themes.${v}Hint`)}
                  icon={<Icon className="size-5 shrink-0 self-center" aria-hidden="true" />}
                />
              ))}
            </RadioGroup>
          </FieldSet>
          <FieldSet>
            <FieldLegend variant="label">{t("display.density")}</FieldLegend>
            <RadioGroup value={prefs.density} onValueChange={(v) => save({ density: v as Density })} className="sm:grid-cols-2">
              {(["comfortable", "compact"] as const).map((d) => (
                <ChoiceCard key={d} id={`density-${d}`} value={d} title={t(`display.${d}`)} description={t(`display.${d}Hint`)} />
              ))}
            </RadioGroup>
          </FieldSet>
        </div>
      </SettingsSection>

      <SettingsSection title={t("display.reset")} description={t("display.resetHint")}>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="outline" className="border-destructive/60 text-destructive-text hover:bg-destructive-soft hover:text-destructive-text">
              {t("display.reset")}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("display.resetConfirmTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("display.resetConfirmBody")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("common:cancel")}</AlertDialogCancel>
              <AlertDialogAction
                className={buttonVariants({ variant: "destructive" })}
                onClick={() => {
                  reset()
                  toast.info(t("display.resetDone"), { description: t("display.resetDoneBody") })
                }}
              >
                {t("display.resetConfirm")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SettingsSection>
    </div>
  )
}
