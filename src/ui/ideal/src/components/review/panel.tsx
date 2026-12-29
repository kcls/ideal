import { Loader2Icon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { describeError } from "@/api/errors"
import {
  api,
  type PanelDecision,
  type ReviewDetail,
  type Scores,
} from "@/api/ideal"
import { FormError, ReviewCard } from "@/components/review/card"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import { useFormat } from "@/hooks/use-format"
import { isOutcome, OUTCOMES, type Outcome } from "@/lib/moves"

/** The panel's criteria, as the prototype ordered them; scores 1-5. */
const CRITERIA = [
  "impact",
  "cost",
  "risk",
  "equity",
  "scalability",
  "alignment",
] as const
type Criterion = (typeof CRITERIA)[number]
const NONE = "none"
const RATIONALE_MAX = 4000

/** A director records the panel's decision, which moves the idea on. */
export function PanelDecisionCard({
  review,
  onDone,
}: {
  review: ReviewDetail
  onDone: () => void
}) {
  const { t } = useTranslation("review")
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [rationale, setRationale] = useState("")
  const [scores, setScores] = useState<Partial<Record<Criterion, number>>>({})
  const [meetingOn, setMeetingOn] = useState("")
  const [missing, setMissing] = useState<("outcome" | "rationale")[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pending, setPending] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const gaps = [
      !outcome && ("outcome" as const),
      !rationale.trim() && ("rationale" as const),
    ].filter((g) => g !== false)
    setMissing(gaps)
    if (gaps.length > 0 || !outcome) {
      document.getElementById(`panel-${gaps[0]}`)?.focus()
      return
    }
    setPending(true)
    setError(null)
    try {
      const sent: Scores = Object.fromEntries(
        CRITERIA.map((c) => [c, scores[c] ?? null])
      )
      await api.panelDecision({
        id: review.idea.id,
        updated_at: review.idea.updated_at,
        outcome,
        rationale: rationale.trim(),
        scores: sent,
        meeting_on: meetingOn || null,
      })
      toast.success(t("panel.recorded"))
      onDone()
    } catch (err) {
      setError(describeError(err))
      setPending(false)
    }
  }

  return (
    <ReviewCard id="panel" title={t("panel.title")} intro={t("panel.intro")}>
      <form noValidate onSubmit={submit} className="flex flex-col gap-5">
        <FieldGroup>
          <Field data-invalid={missing.includes("outcome") || undefined}>
            <FieldLabel htmlFor="panel-outcome">
              {t("panel.outcome")}
            </FieldLabel>
            <Select
              value={outcome ?? undefined}
              onValueChange={(v) => {
                if (!isOutcome(v)) return
                setOutcome(v)
                setMissing((m) => m.filter((g) => g !== "outcome"))
              }}
            >
              <SelectTrigger
                id="panel-outcome"
                aria-invalid={missing.includes("outcome") || undefined}
              >
                <SelectValue placeholder={t("panel.chooseOutcome")} />
              </SelectTrigger>
              <SelectContent>
                {OUTCOMES.map((o) => (
                  <SelectItem key={o} value={o}>
                    {t(`panel.outcomes.${o}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {missing.includes("outcome") && (
              <FieldError>{t("moves.required")}</FieldError>
            )}
          </Field>
          <Field data-invalid={missing.includes("rationale") || undefined}>
            <FieldLabel htmlFor="panel-rationale">
              {t("panel.rationale")}
            </FieldLabel>
            <Textarea
              id="panel-rationale"
              rows={4}
              maxLength={RATIONALE_MAX}
              value={rationale}
              placeholder={t("panel.rationalePlaceholder")}
              aria-required
              aria-invalid={missing.includes("rationale") || undefined}
              onChange={(e) => {
                setRationale(e.target.value)
                setMissing((m) => m.filter((g) => g !== "rationale"))
              }}
            />
            {missing.includes("rationale") && (
              <FieldError>{t("moves.required")}</FieldError>
            )}
          </Field>
          <FieldSet>
            <FieldLegend variant="label">{t("panel.scores")}</FieldLegend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {CRITERIA.map((c) => (
                <Field key={c}>
                  <FieldLabel htmlFor={`panel-score-${c}`}>
                    {t(`panel.criteria.${c}`)}
                  </FieldLabel>
                  <Select
                    value={scores[c] ? String(scores[c]) : NONE}
                    onValueChange={(v) =>
                      setScores((s) => ({
                        ...s,
                        [c]: v === NONE ? undefined : Number(v),
                      }))
                    }
                  >
                    <SelectTrigger id={`panel-score-${c}`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>{t("panel.noScore")}</SelectItem>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <SelectItem key={n} value={String(n)}>
                          {n}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ))}
            </div>
          </FieldSet>
          <Field>
            <FieldLabel htmlFor="panel-meeting">
              {t("panel.meeting")}
            </FieldLabel>
            <Input
              id="panel-meeting"
              type="date"
              value={meetingOn}
              onChange={(e) => setMeetingOn(e.target.value)}
              className="w-48"
            />
          </Field>
        </FieldGroup>
        <FormError error={error} />
        <Button type="submit" className="self-end" disabled={pending}>
          {pending && (
            <Loader2Icon data-icon="inline-start" className="animate-spin" />
          )}
          {t("panel.record")}
        </Button>
      </form>
    </ReviewCard>
  )
}

/** The panel's past decisions on the idea, with their scores. */
export function DecisionsCard({ decisions }: { decisions: PanelDecision[] }) {
  const { t } = useTranslation("review")
  // As decided ("Approved"), not as offered ("Approve → Scoping").
  const { t: ti } = useTranslation("idea")
  const format = useFormat()
  return (
    <ReviewCard id="decisions" title={t("panel.past")}>
      <ol className="flex flex-col gap-4">
        {decisions.map((d) => {
          const scored = CRITERIA.filter((c) => d.scores[c] != null)
          return (
            <li key={d.id} className="flex flex-col gap-1 border-s-2 ps-3">
              <span className="text-sm font-bold">
                {isOutcome(d.outcome) ? ti(`outcomes.${d.outcome}`) : d.outcome}
              </span>
              <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-body">
                {d.rationale}
              </p>
              {scored.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  {scored
                    .map((c) => `${t(`panel.criteria.${c}`)} ${d.scores[c]}`)
                    .join(" · ")}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {t("panel.decidedBy", {
                  name: d.decided_by.display_name ?? t("unknownPerson"),
                  date: format.date(d.decided_at),
                })}
                {d.meeting_on &&
                  ` · ${t("panel.meetingOn", { date: format.day(d.meeting_on) })}`}
              </p>
            </li>
          )
        })}
      </ol>
    </ReviewCard>
  )
}
