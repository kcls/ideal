import { Loader2Icon } from "lucide-react"
import { useId, useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"

import { describeError } from "@/api/errors"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  isReason,
  NOTE_MAX,
  OTHER,
  REASONS,
  type Reason,
} from "@/lib/moderation"

export type HideInput = {
  reason: Reason
  note: string | null
  notifyAuthor: boolean
}

/**
 * Hide an idea or a comment (with a reason, a note for moderators, and
 * whether to tell the author), or restore one (with an optional note).
 * TODO Q31, Q32. The parent does the call; errors show in the dialog.
 */
export function ModerationDialog({
  open,
  onOpenChange,
  mode,
  target,
  onHide,
  onRestore,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  mode: "hide" | "restore"
  target: "idea" | "comment"
  onHide: (input: HideInput) => Promise<void>
  onRestore: (note: string | null) => Promise<void>
}) {
  const { t } = useTranslation("idea")
  const { t: tc } = useTranslation()
  const ids = useId()
  const [reason, setReason] = useState<Reason>("not_appropriate")
  const [note, setNote] = useState("")
  const [notifyAuthor, setNotifyAuthor] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [noteMissing, setNoteMissing] = useState(false)
  const [pending, setPending] = useState(false)

  const reset = () => {
    setReason("not_appropriate")
    setNote("")
    setNotifyAuthor(false)
    setError(null)
    setNoteMissing(false)
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const trimmed = note.trim() || null
    if (mode === "hide" && reason === OTHER && !trimmed) {
      setNoteMissing(true)
      document.getElementById(`${ids}-note`)?.focus()
      return
    }
    setPending(true)
    setError(null)
    try {
      if (mode === "hide") await onHide({ reason, note: trimmed, notifyAuthor })
      else await onRestore(trimmed)
      reset()
      onOpenChange(false)
    } catch (err) {
      setError(describeError(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return
        if (!next) reset()
        onOpenChange(next)
      }}
    >
      <DialogContent>
        <form onSubmit={submit} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{t(`moderation.${mode}.title.${target}`)}</DialogTitle>
            <DialogDescription>
              {t(`moderation.${mode}.description.${target}`)}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            {mode === "hide" && (
              <Field>
                <FieldLabel htmlFor={`${ids}-reason`}>
                  {t("moderation.reason")}
                </FieldLabel>
                <Select
                  value={reason}
                  onValueChange={(v) => isReason(v) && setReason(v)}
                >
                  <SelectTrigger id={`${ids}-reason`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {REASONS.map((r) => (
                      <SelectItem key={r} value={r}>
                        {t(`moderation.reasons.${r}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            )}
            <Field data-invalid={noteMissing || undefined}>
              <FieldLabel htmlFor={`${ids}-note`}>
                {mode === "hide" && reason === OTHER
                  ? t("moderation.noteRequired")
                  : t("moderation.noteOptional")}
              </FieldLabel>
              <Textarea
                id={`${ids}-note`}
                value={note}
                maxLength={NOTE_MAX}
                aria-invalid={noteMissing || undefined}
                aria-describedby={`${ids}-note-hint`}
                onChange={(e) => {
                  setNote(e.target.value)
                  setNoteMissing(false)
                }}
              />
              <FieldDescription id={`${ids}-note-hint`}>
                {t("moderation.noteHint")}
              </FieldDescription>
              {noteMissing && (
                <FieldError>{t("moderation.noteNeeded")}</FieldError>
              )}
            </Field>
            {mode === "hide" && (
              <Field orientation="horizontal">
                <Checkbox
                  id={`${ids}-notify`}
                  checked={notifyAuthor}
                  onCheckedChange={(v) => setNotifyAuthor(v === true)}
                />
                <FieldLabel htmlFor={`${ids}-notify`} className="font-normal">
                  {t("moderation.notifyAuthor")}
                </FieldLabel>
              </Field>
            )}
          </FieldGroup>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => {
                reset()
                onOpenChange(false)
              }}
            >
              {tc("actions.cancel")}
            </Button>
            <Button
              type="submit"
              variant={mode === "hide" ? "destructive" : "default"}
              disabled={pending}
            >
              {pending && (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              )}
              {t(`moderation.${mode}.confirm`)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
