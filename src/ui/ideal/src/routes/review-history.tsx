import { useTranslation } from "react-i18next"
import { useLoaderData, type LoaderFunctionArgs } from "react-router"

import { api, type HistoryRow } from "@/api/ideal"
import { useFormat } from "@/hooks/use-format"
import { orRefused, requireIdParam } from "@/lib/loader"
import { isStage } from "@/lib/stages"

export async function loader({ params }: LoaderFunctionArgs) {
  const id = requireIdParam(params.id)
  const history = await orRefused(api.history(id))
  return { rows: history.rows }
}

/** The event kinds the history names (events.rs). */
const KINDS = [
  "submitted",
  "edited",
  "withdrawn",
  "routed",
  "unrouted",
  "primary_changed",
  "manager_assigned",
  "returned_to_intake",
  "stage_changed",
  "panel_decided",
  "pathway_set",
  "tracking_updated",
  "feasibility_saved",
  "scoping_saved",
  "note_added",
  "note_removed",
  "attachment_added",
  "attachment_removed",
  "idea_hidden",
  "idea_restored",
  "comment_hidden",
  "comment_restored",
] as const

type Kind = (typeof KINDS)[number]
const isKind = (v: string): v is Kind =>
  (KINDS as readonly string[]).includes(v)

/** Everything that happened to the idea, oldest first: the audit trail. */
export function Component() {
  const { rows } = useLoaderData<typeof loader>()
  const { t } = useTranslation("review")
  const { t: tc } = useTranslation()
  const format = useFormat()

  const stageName = (s: string | null | undefined) =>
    isStage(s) ? tc(`stages.${s}`) : (s ?? "")
  const what = (row: HistoryRow) => {
    const label = isKind(row.kind) ? t(`history.kinds.${row.kind}`) : row.kind
    const parts = [label]
    if (row.department) parts.push(row.department.name)
    if (row.from_stage || row.to_stage)
      parts.push(
        t("history.stages", {
          from: stageName(row.from_stage),
          to: stageName(row.to_stage),
        })
      )
    return parts.join(" · ")
  }

  return (
    <section
      aria-labelledby="history-heading"
      className="flex flex-col gap-4 rounded-[20px] border bg-card p-5 shadow-card"
    >
      <div>
        <h2 id="history-heading" className="text-base font-extrabold">
          {t("history.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("history.intro")}</p>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("history.empty")}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-col gap-0.5 border-s-2 ps-3">
              <span className="text-sm font-semibold">{what(row)}</span>
              <span className="text-xs text-muted-foreground">
                {row.actor?.display_name ?? t("history.system")} ·{" "}
                <time dateTime={row.created_at}>
                  {format.dateTime(row.created_at)}
                </time>
              </span>
              {row.note && (
                <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-body">
                  {row.note}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
