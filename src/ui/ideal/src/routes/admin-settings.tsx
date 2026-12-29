import { Loader2Icon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { useLoaderData, useRevalidator } from "react-router"
import { toast } from "sonner"

import { describeError } from "@/api/errors"
import { api, type Settings } from "@/api/ideal"
import { FormError } from "@/components/review/card"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { weekdayName } from "@/lib/format"

export async function loader() {
  return { settings: await api.settings() }
}

/** settings.rs's ranges. */
const RANGES = {
  feasibility_sla_days: [1, 365],
  feasibility_due_soon_days: [0, 60],
} as const

type NumberKey = keyof typeof RANGES

function SettingsForm({
  initial,
  updatedAt,
  onSaved,
}: {
  initial: Settings
  updatedAt: string | null
  onSaved: () => void
}) {
  const { t, i18n } = useTranslation("admin")
  const locale = i18n.resolvedLanguage ?? "en"
  const [text, setText] = useState<Record<NumberKey, string>>({
    feasibility_sla_days: String(initial.feasibility_sla_days),
    feasibility_due_soon_days: String(initial.feasibility_due_soon_days),
  })
  const [weekday, setWeekday] = useState(initial.panel_default_weekday)
  const [week, setWeek] = useState(initial.panel_default_week_of_month)
  const [bad, setBad] = useState<NumberKey[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const valueOf = (key: NumberKey): number | null => {
    const v = text[key].trim()
    const [min, max] = RANGES[key]
    if (!/^\d+$/.test(v)) return null
    const n = Number(v)
    return n >= min && n <= max ? n : null
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const keys = Object.keys(RANGES) as NumberKey[]
    const wrong = keys.filter((k) => valueOf(k) === null)
    setBad(wrong)
    if (wrong.length > 0) {
      document.getElementById(`setting-${wrong[0]}`)?.focus()
      return
    }
    setPending(true)
    setError(null)
    try {
      await api.updateSettings(
        {
          feasibility_sla_days: valueOf("feasibility_sla_days")!,
          feasibility_due_soon_days: valueOf("feasibility_due_soon_days")!,
          panel_default_weekday: weekday,
          panel_default_week_of_month: week,
        },
        updatedAt
      )
      toast.success(t("settings.saved"))
      onSaved()
    } catch (err) {
      setError(describeError(err))
    } finally {
      setPending(false)
    }
  }

  const numberField = (key: NumberKey) => {
    const [min, max] = RANGES[key]
    const wrong = bad.includes(key)
    return (
      <Field data-invalid={wrong || undefined}>
        <FieldLabel htmlFor={`setting-${key}`}>
          {t(`settings.${key}.label`)}
        </FieldLabel>
        <Input
          id={`setting-${key}`}
          inputMode="numeric"
          className="w-28"
          value={text[key]}
          aria-invalid={wrong || undefined}
          aria-describedby={`setting-${key}-hint`}
          onChange={(e) => {
            setText((s) => ({ ...s, [key]: e.target.value }))
            setBad((b) => b.filter((k) => k !== key))
          }}
        />
        <FieldDescription id={`setting-${key}-hint`}>
          {t(`settings.${key}.hint`, { min, max })}
        </FieldDescription>
        {wrong && <FieldError>{t("settings.range", { min, max })}</FieldError>}
      </Field>
    )
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <FieldGroup>
        {numberField("feasibility_sla_days")}
        {numberField("feasibility_due_soon_days")}
        <Field>
          <FieldLabel htmlFor="setting-weekday">
            {t("settings.weekday.label")}
          </FieldLabel>
          <Select
            value={String(weekday)}
            onValueChange={(v) => setWeekday(Number(v))}
          >
            <SelectTrigger id="setting-weekday" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[0, 1, 2, 3, 4, 5, 6].map((d) => (
                <SelectItem key={d} value={String(d)}>
                  {weekdayName(d, locale)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field>
          <FieldLabel htmlFor="setting-week">
            {t("settings.week.label")}
          </FieldLabel>
          <Select
            value={String(week)}
            onValueChange={(v) => setWeek(Number(v))}
          >
            <SelectTrigger id="setting-week" className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {([1, 2, 3, 4, 5] as const).map((w) => (
                <SelectItem key={w} value={String(w)}>
                  {t(`settings.week.options.${w}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldDescription>
            {t("settings.week.hint", {
              when: t(`settings.week.options.${week as 1 | 2 | 3 | 4 | 5}`),
              day: weekdayName(weekday, locale),
            })}
          </FieldDescription>
        </Field>
      </FieldGroup>
      <FormError error={error} />
      <Button type="submit" className="self-start" disabled={pending}>
        {pending && (
          <Loader2Icon data-icon="inline-start" className="animate-spin" />
        )}
        {t("settings.save")}
      </Button>
    </form>
  )
}

/** IdeaL's settings: the feasibility clock and the panel's usual day. */
export function Component() {
  const { settings } = useLoaderData<typeof loader>()
  const { t } = useTranslation("admin")
  const revalidator = useRevalidator()
  return (
    <section
      aria-labelledby="settings-heading"
      className="flex max-w-2xl flex-col gap-4 rounded-[20px] border bg-card p-5 shadow-card"
    >
      <div>
        <h2 id="settings-heading" className="text-lg font-extrabold">
          {t("settings.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("settings.intro")}</p>
      </div>
      <SettingsForm
        // After a save, start again from what the API holds.
        key={settings.updated_at ?? "defaults"}
        initial={settings}
        updatedAt={settings.updated_at ?? null}
        onSaved={() => void revalidator.revalidate()}
      />
    </section>
  )
}
