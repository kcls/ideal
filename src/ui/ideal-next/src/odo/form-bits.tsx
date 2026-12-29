import { forwardRef } from "react"
import { Trans, useTranslation } from "react-i18next"
import { CircleAlertIcon } from "lucide-react"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { FieldError } from "@/components/ui/field"

/**
 * Visual asterisk; the input's `required` attribute is what screen readers announce.
 * Sits 2 px after the label text. Inside flex labels (which space children 8 px apart)
 * a negative start margin pulls it back to the same 2 px.
 */
export function RequiredMark() {
  return (
    <span
      aria-hidden="true"
      className="ms-0.5 font-bold text-destructive-text [[data-slot=field-label]>&]:-ms-1.5 [[data-slot=label]>&]:-ms-1.5"
    >
      *
    </span>
  )
}

export function RequiredLegend() {
  const { t } = useTranslation("odo", { keyPrefix: "form" })
  return (
    <p className="text-sm text-muted-foreground">
      <Trans t={t} i18nKey="requiredLegend" components={{ req: <RequiredMark /> }} />
    </p>
  )
}

export function FormError({ id, message }: { id: string; message?: string }) {
  if (!message) return null
  return (
    <FieldError id={id} className="flex items-center gap-1.5">
      <CircleAlertIcon className="size-4 shrink-0" aria-hidden="true" />
      {message}
    </FieldError>
  )
}

export interface SummaryError {
  fieldId: string
  message: string
}

/** Error summary: takes focus on a failed submit and links to each field. */
export const ErrorSummary = forwardRef<HTMLDivElement, { errors: SummaryError[] }>(function ErrorSummary({ errors }, ref) {
  const { t } = useTranslation("odo", { keyPrefix: "form" })
  if (!errors.length) return null
  return (
    <Alert ref={ref} variant="destructive" tabIndex={-1} role="group" aria-labelledby="error-summary-title" className="outline-none">
      <CircleAlertIcon />
      <AlertTitle id="error-summary-title">{t("errorSummary", { count: errors.length })}</AlertTitle>
      <AlertDescription>
        <ul className="mt-1 list-disc space-y-1 ps-5">
          {errors.map((e) => (
            <li key={e.fieldId}>
              <a
                href={`#${e.fieldId}`}
                className="font-semibold text-destructive-text underline underline-offset-4"
                onClick={(ev) => {
                  ev.preventDefault()
                  document.getElementById(e.fieldId)?.focus()
                }}
              >
                {e.message}
              </a>
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
})
