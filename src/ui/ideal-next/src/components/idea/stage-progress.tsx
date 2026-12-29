import { useTranslation } from "react-i18next"
import { CheckIcon } from "lucide-react"
import { isClosed, MAIN_PATH, stepOf, TONE_CLASSES, toneOf, type Stage } from "@/lib/stages"
import { useFormat } from "@/lib/use-format"
import { cn } from "@/lib/utils"

/**
 * Where the idea is in the workflow: the main path as a list, done up to the idea's
 * stage, with when it got there and when the next step is expected. A closed idea says
 * so above the path it left.
 */
export function StageProgress({ stage, enteredAt, nextStepOn }: { stage: Stage; enteredAt: string; nextStepOn: string | null | undefined }) {
  const { t } = useTranslation("idea")
  const { t: tc } = useTranslation()
  const format = useFormat()
  const step = stepOf(stage)
  const tone = TONE_CLASSES[toneOf(stage)]
  return (
    <section aria-labelledby="progress-heading" className="flex flex-col gap-3 rounded-xl border bg-card p-5">
      <h2 id="progress-heading" className="font-semibold">
        {t("progress.title")}
      </h2>
      {isClosed(stage) && (
        <p className={cn("text-sm font-semibold", tone.text)}>
          {tc(`stages.${stage}`)}
          <span className="block text-xs font-normal text-muted-foreground">{t("progress.since", { date: format.date(enteredAt) })}</span>
        </p>
      )}
      <ol className="flex flex-col">
        {MAIN_PATH.map((s, i) => {
          const n = i + 1
          const state = step === null ? "off" : n < step ? "done" : n === step ? "current" : "todo"
          // Revisions sit at the panel's step under their own name.
          const label = state === "current" ? tc(`stages.${stage}`) : tc(`stages.${s}`)
          return (
            <li key={s} aria-current={state === "current" ? "step" : undefined} className="relative flex gap-3 pb-4 last:pb-0">
              {n < MAIN_PATH.length && (
                <span aria-hidden="true" className={cn("absolute start-[11px] top-6 bottom-0 w-0.5", state === "done" ? "bg-stage-done" : "bg-border")} />
              )}
              <span
                aria-hidden="true"
                className={cn(
                  "relative flex size-6 shrink-0 items-center justify-center rounded-full border-2",
                  state === "done" && "border-stage-done bg-stage-done text-card",
                  state === "current" && cn("border-transparent", tone.fill),
                  (state === "todo" || state === "off") && "border-input bg-card",
                )}
              >
                {state === "done" && <CheckIcon className="size-3.5" />}
                {state === "current" && <span className="size-2 rounded-full bg-card" />}
              </span>
              <span className="flex flex-col">
                <span className={cn("text-sm", state === "current" && cn("font-semibold", tone.text), (state === "todo" || state === "off") && "text-muted-foreground")}>
                  {label}
                  <span className="sr-only">, {t(`progress.state.${state}`)}</span>
                </span>
                {state === "current" && <span className="text-xs text-muted-foreground">{t("progress.since", { date: format.date(enteredAt) })}</span>}
              </span>
            </li>
          )
        })}
      </ol>
      {nextStepOn && !isClosed(stage) && <p className="rounded-md bg-muted px-3 py-2 text-sm">{t("progress.nextStep", { date: format.day(nextStepOn) })}</p>}
    </section>
  )
}
