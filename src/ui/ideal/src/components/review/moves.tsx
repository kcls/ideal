import { Loader2Icon } from "lucide-react"
import { useId, useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { describeError } from "@/api/errors"
import { api, type Move, type ReviewDetail } from "@/api/ideal"
import { FormError, ReviewCard } from "@/components/review/card"
import { Button } from "@/components/ui/button"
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
  blockersOf,
  inputsOf,
  isPathway,
  isSetback,
  moveKey,
  ordered,
  PATHWAYS,
  type Pathway,
} from "@/lib/moves"
import { isStage, type Stage } from "@/lib/stages"

/** workflow.rs NOTE_MAX, for both notes. */
const NOTE_MAX = 2000

/** One move's dialog: what it needs, then the call. */
function MoveDialog({
  review,
  move,
  label,
  onOpenChange,
  onDone,
}: {
  review: ReviewDetail
  move: Move
  label: string
  onOpenChange: (open: boolean) => void
  onDone: () => void
}) {
  const { t } = useTranslation("review")
  const { t: tc } = useTranslation()
  const { t: ti } = useTranslation("idea")
  const id = useId()
  const inputs = inputsOf(move)
  const needsReason = inputs.includes("reason")
  const needsPublic = inputs.includes("public_reason")
  const needsPathway = inputs.includes("pathway")
  const [note, setNote] = useState("")
  const [publicNote, setPublicNote] = useState("")
  const [pathway, setPathway] = useState<Pathway | null>(null)
  const [missing, setMissing] = useState<string[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const gaps = [
      needsPathway && !pathway && "pathway",
      needsPublic && !publicNote.trim() && "public",
      needsReason && !note.trim() && "note",
    ].filter((g): g is string => Boolean(g))
    setMissing(gaps)
    if (gaps.length > 0) {
      document.getElementById(`${id}-${gaps[0]}`)?.focus()
      return
    }
    setPending(true)
    setError(null)
    try {
      const to = move.to_stage
      await api.transition({
        id: review.idea.id,
        updated_at: review.idea.updated_at,
        to_stage: to,
        note: note.trim() || null,
        public_note: publicNote.trim() || null,
        implementation_path: pathway,
      })
      toast.success(
        t("moves.done", { stage: isStage(to) ? tc(`stages.${to}`) : to })
      )
      onOpenChange(false)
      onDone()
    } catch (err) {
      setError(describeError(err))
      setPending(false)
    }
  }

  const filled = (key: string) => setMissing((m) => m.filter((g) => g !== key))

  const required = (key: string) =>
    missing.includes(key) && (
      <FieldError id={`${id}-${key}-error`}>{t("moves.required")}</FieldError>
    )

  return (
    <Dialog open onOpenChange={(open) => !pending && onOpenChange(open)}>
      <DialogContent>
        <form noValidate onSubmit={submit} className="flex flex-col gap-5">
          <DialogHeader>
            <DialogTitle>{label}</DialogTitle>
            <DialogDescription>
              {isSetback(move) ? t("moves.setbackIntro") : t("moves.intro")}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            {needsPathway && (
              <Field data-invalid={missing.includes("pathway") || undefined}>
                <FieldLabel htmlFor={`${id}-pathway`}>
                  {t("moves.pathway")}
                </FieldLabel>
                <Select
                  value={pathway ?? undefined}
                  onValueChange={(v) => {
                    if (!isPathway(v)) return
                    setPathway(v)
                    filled("pathway")
                  }}
                >
                  <SelectTrigger
                    id={`${id}-pathway`}
                    aria-invalid={missing.includes("pathway") || undefined}
                  >
                    <SelectValue placeholder={t("moves.choosePathway")} />
                  </SelectTrigger>
                  <SelectContent>
                    {PATHWAYS.map((p) => (
                      <SelectItem key={p} value={p}>
                        {ti(`pathways.${p}`)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {required("pathway")}
              </Field>
            )}
            <Field data-invalid={missing.includes("public") || undefined}>
              <FieldLabel htmlFor={`${id}-public`}>
                {needsPublic ? t("moves.publicReason") : t("moves.publicNote")}
              </FieldLabel>
              <Textarea
                id={`${id}-public`}
                rows={3}
                maxLength={NOTE_MAX}
                value={publicNote}
                aria-required={needsPublic || undefined}
                aria-invalid={missing.includes("public") || undefined}
                aria-describedby={`${id}-public-hint`}
                onChange={(e) => {
                  setPublicNote(e.target.value)
                  filled("public")
                }}
              />
              <FieldDescription id={`${id}-public-hint`}>
                {t("moves.publicHint")}
              </FieldDescription>
              {required("public")}
            </Field>
            <Field data-invalid={missing.includes("note") || undefined}>
              <FieldLabel htmlFor={`${id}-note`}>
                {needsReason ? t("moves.reason") : t("moves.note")}
              </FieldLabel>
              <Textarea
                id={`${id}-note`}
                rows={3}
                maxLength={NOTE_MAX}
                value={note}
                aria-required={needsReason || undefined}
                aria-invalid={missing.includes("note") || undefined}
                aria-describedby={`${id}-note-hint`}
                onChange={(e) => {
                  setNote(e.target.value)
                  filled("note")
                }}
              />
              <FieldDescription id={`${id}-note-hint`}>
                {t("moves.noteHint")}
              </FieldDescription>
              {required("note")}
            </Field>
          </FieldGroup>
          <FormError error={error} />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              {tc("actions.cancel")}
            </Button>
            <Button
              type="submit"
              variant={isSetback(move) ? "destructive" : "default"}
              disabled={pending}
            >
              {pending && (
                <Loader2Icon
                  data-icon="inline-start"
                  className="animate-spin"
                />
              )}
              {label}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/**
 * The stage moves this caller may make (`review/get`'s moves). A move
 * whose preconditions aren't met is shown, disabled, with what's missing.
 */
export function MovesCard({
  review,
  onDone,
}: {
  review: ReviewDetail
  onDone: () => void
}) {
  const { t } = useTranslation("review")
  const { t: tc } = useTranslation()
  const [open, setOpen] = useState<Move | null>(null)
  const from = review.idea.stage as Stage
  const moves = ordered(review.moves)
  const labelOf = (m: Move) =>
    t(`moves.labels.${moveKey(from, m.to_stage)}`, {
      stage: isStage(m.to_stage) ? tc(`stages.${m.to_stage}`) : m.to_stage,
    })
  return (
    <ReviewCard
      id="moves"
      title={t("moves.title")}
      intro={moves.length === 0 ? t("moves.none") : undefined}
    >
      {moves.length > 0 && (
        <ul className="flex flex-col gap-2">
          {moves.map((m) => {
            const blockers = blockersOf(m, review)
            const hintId = `move-${m.to_stage}-hint`
            return (
              <li key={m.to_stage} className="flex flex-col gap-1">
                <Button
                  variant={isSetback(m) ? "outline" : "default"}
                  className="justify-start"
                  disabled={blockers.length > 0}
                  aria-describedby={blockers.length > 0 ? hintId : undefined}
                  onClick={() => setOpen(m)}
                >
                  {labelOf(m)}
                </Button>
                {blockers.length > 0 && (
                  <p id={hintId} className="text-xs text-muted-foreground">
                    {blockers.map((b) => t(`moves.blockers.${b}`)).join(" ")}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {open && (
        <MoveDialog
          review={review}
          move={open}
          label={labelOf(open)}
          onOpenChange={(o) => !o && setOpen(null)}
          onDone={onDone}
        />
      )}
    </ReviewCard>
  )
}
