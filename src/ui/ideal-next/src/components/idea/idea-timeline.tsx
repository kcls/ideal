import { useTranslation } from "react-i18next"
import type { TimelineEntry } from "@/api/ideal"
import { isStage } from "@/lib/stages"
import { useFormat } from "@/lib/use-format"
import { isOutcome, isPathway } from "@/lib/workflow"

/**
 * The idea's public progress (idea/timeline): submission, stage changes, the panel's
 * outcomes and rationale, the pathway, and public notes; newest first.
 */
export function IdeaTimeline({ entries }: { entries: TimelineEntry[] }) {
  const { t } = useTranslation("idea")
  const { t: tc } = useTranslation()
  const format = useFormat()

  const headline = (e: TimelineEntry): string => {
    switch (e.kind) {
      case "submitted":
        return t("timeline.submitted")
      case "stage":
        return isStage(e.stage) ? t("timeline.stage", { stage: tc(`stages.${e.stage}`) }) : t("timeline.stageUnknown")
      case "panel_decision":
        return t("timeline.decision", { outcome: isOutcome(e.outcome) ? t(`outcomes.${e.outcome}`) : e.outcome })
      case "pathway":
        return t("timeline.pathway", { pathway: isPathway(e.implementation_path) ? t(`pathways.${e.implementation_path}`) : e.implementation_path })
      case "note":
        return t("timeline.note", { name: e.author?.display_name ?? tc("unknownPerson") })
    }
  }

  return (
    <section aria-labelledby="timeline-heading" className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <h2 id="timeline-heading" className="font-semibold">
        {t("timeline.title")}
      </h2>
      <ol className="flex flex-col gap-4">
        {[...entries].reverse().map((e, i) => {
          const text = e.rationale ?? e.body
          return (
            <li key={`${e.kind}-${e.at}-${i}`} className="flex flex-col gap-1 border-s-2 ps-4">
              <span className="text-sm font-semibold">{headline(e)}</span>
              <time dateTime={e.at} className="text-xs text-muted-foreground">
                {format.date(e.at)}
              </time>
              {text && <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
