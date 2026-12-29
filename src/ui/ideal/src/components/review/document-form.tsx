import { Loader2Icon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { describeError } from "@/api/errors"
import type { UserRef } from "@/api/ideal"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import { Textarea } from "@/components/ui/textarea"
import { useFormat } from "@/hooks/use-format"

/** The API's limit on each field (documents.rs FIELD_MAX). */
export const FIELD_MAX = 4000

export type DocumentField = {
  key: string
  label: string
  hint?: string
  required: boolean
}

export type DocumentValues = Record<string, string>

/**
 * A review document (the feasibility summary, the scoping plan): its
 * fields as text areas while it may be written, else as text. The parent
 * saves; a failure shows above the button.
 */
export function DocumentForm({
  id,
  fields,
  initial,
  editable,
  closedNote,
  saved,
  saveLabel,
  onSave,
}: {
  id: string
  fields: DocumentField[]
  initial: DocumentValues
  editable: boolean
  /** Why it can't be written now. */
  closedNote: string
  saved: { by: UserRef; at: string } | null
  saveLabel: string
  onSave: (values: DocumentValues) => Promise<void>
}) {
  const { t } = useTranslation("review")
  const format = useFormat()
  const [values, setValues] = useState(initial)
  const [missing, setMissing] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const empty = fields
      .filter((f) => f.required && !values[f.key]?.trim())
      .map((f) => f.key)
    setMissing(empty)
    if (empty.length > 0) {
      document.getElementById(`${id}-${empty[0]}`)?.focus()
      return
    }
    setPending(true)
    setError(null)
    try {
      await onSave(values)
      toast.success(t("documents.saved"))
    } catch (err) {
      setError(describeError(err))
    } finally {
      setPending(false)
    }
  }

  const savedLine = saved && (
    <p className="text-xs text-muted-foreground">
      {t("documents.lastSaved", {
        name: saved.by.display_name ?? t("unknownPerson"),
        date: format.dateTime(saved.at),
      })}
    </p>
  )

  if (!editable) {
    const written = fields.filter((f) => initial[f.key]?.trim())
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{closedNote}</p>
        {written.length === 0 ? (
          <p className="text-sm">{t("documents.notWritten")}</p>
        ) : (
          <dl className="flex flex-col gap-4">
            {written.map((f) => (
              <div key={f.key} className="flex flex-col gap-1">
                <dt className="text-sm font-bold">{f.label}</dt>
                <dd className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-body">
                  {initial[f.key]}
                </dd>
              </div>
            ))}
          </dl>
        )}
        {savedLine}
      </div>
    )
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-5">
      <FieldGroup>
        {fields.map((f) => {
          const fieldId = `${id}-${f.key}`
          const isMissing = missing.includes(f.key)
          const describedBy =
            [f.hint && `${fieldId}-hint`, isMissing && `${fieldId}-error`]
              .filter(Boolean)
              .join(" ") || undefined
          return (
            <Field key={f.key} data-invalid={isMissing || undefined}>
              <FieldLabel htmlFor={fieldId}>
                {f.label}
                {!f.required && (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    {t("documents.optional")}
                  </span>
                )}
              </FieldLabel>
              <Textarea
                id={fieldId}
                rows={4}
                maxLength={FIELD_MAX}
                value={values[f.key] ?? ""}
                aria-required={f.required || undefined}
                aria-invalid={isMissing || undefined}
                aria-describedby={describedBy}
                onChange={(e) => {
                  setValues((v) => ({ ...v, [f.key]: e.target.value }))
                  if (isMissing) setMissing((m) => m.filter((k) => k !== f.key))
                }}
              />
              {f.hint && (
                <FieldDescription id={`${fieldId}-hint`}>
                  {f.hint}
                </FieldDescription>
              )}
              {isMissing && (
                <FieldError id={`${fieldId}-error`}>
                  {t("documents.required")}
                </FieldError>
              )}
            </Field>
          )
        })}
      </FieldGroup>
      {error && (
        <p role="alert" className="text-sm font-semibold text-destructive">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {savedLine ?? <span />}
        <Button type="submit" disabled={pending}>
          {pending && (
            <Loader2Icon data-icon="inline-start" className="animate-spin" />
          )}
          {saveLabel}
        </Button>
      </div>
    </form>
  )
}
