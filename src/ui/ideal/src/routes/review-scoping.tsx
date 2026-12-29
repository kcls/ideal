import { useTranslation } from "react-i18next"

import { api } from "@/api/ideal"
import { DocumentForm } from "@/components/review/document-form"
import { useReview } from "@/routes/review"

/** Where the plan is written (documents.rs SCOPING_STAGES). */
const STAGES = ["scoping", "implementation"]
const FIELDS = [
  "pilot_design",
  "testing_scope",
  "success_metrics",
  "resource_needs",
  "dependencies_risks",
  "change_management",
  "equity_accessibility",
  "budget_path",
] as const

/** The Scoping & Planning document, for an approved idea. */
export function Component() {
  const { review, reload } = useReview()
  const { t } = useTranslation("review")
  const plan = review.scoping
  const idea = review.idea
  return (
    <section
      aria-labelledby="scoping-heading"
      className="flex flex-col gap-4 rounded-[20px] border bg-card p-5 shadow-card"
    >
      <div>
        <h2 id="scoping-heading" className="text-base font-extrabold">
          {t("scoping.title")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("scoping.intro")}</p>
      </div>
      <DocumentForm
        key={plan?.updated_at ?? "new"}
        id="scoping"
        fields={FIELDS.map((key) => ({
          key,
          label: t(`scoping.fields.${key}`),
          required: false,
        }))}
        initial={Object.fromEntries(FIELDS.map((k) => [k, plan?.[k] ?? ""]))}
        editable={STAGES.includes(idea.stage)}
        closedNote={t("scoping.closed")}
        saved={plan ? { by: plan.updated_by, at: plan.updated_at } : null}
        saveLabel={plan ? t("scoping.update") : t("scoping.save")}
        onSave={async (v) => {
          await api.saveScoping({
            id: idea.id,
            ...Object.fromEntries(FIELDS.map((k) => [k, v[k].trim() || null])),
            updated_at: plan?.updated_at ?? null,
          })
          reload()
        }}
      />
    </section>
  )
}
