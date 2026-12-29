import { useTranslation } from "react-i18next"

import { api } from "@/api/ideal"
import { DocumentForm } from "@/components/review/document-form"
import { useReview } from "@/routes/review"

/** Where the summary is written (documents.rs FEASIBILITY_STAGES). */
const STAGES = ["feasibility_review", "revisions_requested", "panel_review"]
const FIELDS = [
  "feasibility",
  "cost",
  "security",
  "resources",
  "recommendation",
] as const

/** The Feasibility & Cost Summary: the assessment the panel reads. */
export function Component() {
  const { review, reload } = useReview()
  const { t } = useTranslation("review")
  const summary = review.feasibility
  const idea = review.idea
  return (
    <section
      aria-labelledby="feasibility-heading"
      className="flex flex-col gap-4 rounded-[20px] border bg-card p-5 shadow-card"
    >
      <div>
        <h2 id="feasibility-heading" className="text-base font-extrabold">
          {t("feasibility.title")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {t("feasibility.intro")}
        </p>
      </div>
      <DocumentForm
        // A new key after each save starts the form from what was saved.
        key={summary?.updated_at ?? "new"}
        id="feasibility"
        fields={FIELDS.map((key) => ({
          key,
          label: t(`feasibility.fields.${key}`),
          required: key !== "recommendation",
        }))}
        initial={Object.fromEntries(FIELDS.map((k) => [k, summary?.[k] ?? ""]))}
        editable={STAGES.includes(idea.stage)}
        closedNote={t("feasibility.closed")}
        saved={
          summary ? { by: summary.updated_by, at: summary.updated_at } : null
        }
        saveLabel={summary ? t("feasibility.update") : t("feasibility.save")}
        onSave={async (v) => {
          await api.saveFeasibility({
            id: idea.id,
            feasibility: v.feasibility.trim(),
            cost: v.cost.trim(),
            security: v.security.trim(),
            resources: v.resources.trim(),
            recommendation: v.recommendation.trim() || null,
            updated_at: summary?.updated_at ?? null,
          })
          reload()
        }}
      />
    </section>
  )
}
