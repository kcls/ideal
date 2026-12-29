import { useTranslation } from "react-i18next"
import { useLoaderData, useNavigate } from "react-router"
import { toast } from "sonner"
import { LightbulbIcon } from "lucide-react"
import { api } from "@/api/ideal"
import { attachFiles } from "@/components/idea/attachments"
import { IdeaForm } from "@/components/idea/idea-form"
import { PageHeading } from "@/components/page-heading"
import { EMPTY } from "@/lib/idea-form"
import { odoOrg } from "@/odo/odo-org"

export async function loader() {
  const [categories, goals, root] = await Promise.all([api.categories(), api.goals(), odoOrg.tree()])
  return { categories: categories.rows, goals: goals.rows.filter((g) => g.is_active), root }
}

/** Tips and what happens next, beside the form. */
function Rail() {
  const { t } = useTranslation("idea")
  const steps = ["support", "feasibility", "panel"] as const
  return (
    <aside className="flex flex-col gap-6">
      <section aria-labelledby="tips-heading" className="rounded-xl border border-brand/30 bg-brand-soft p-5">
        <h2 id="tips-heading" className="mb-3 flex items-center gap-2 font-semibold">
          <LightbulbIcon aria-hidden="true" className="size-4 text-brand-text" />
          {t("new.tips.title")}
        </h2>
        <ul className="flex list-disc flex-col gap-2 ps-5 text-sm">
          <li>{t("new.tips.problem")}</li>
          <li>{t("new.tips.specific")}</li>
          <li>{t("new.tips.one")}</li>
          <li>{t("new.tips.similar")}</li>
        </ul>
      </section>
      <section aria-labelledby="next-heading" className="rounded-xl border bg-card p-5">
        <h2 id="next-heading" className="mb-3 font-semibold">
          {t("new.next.title")}
        </h2>
        <ol className="flex flex-col gap-3 text-sm">
          {steps.map((step, i) => (
            <li key={step} className="flex gap-3">
              <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                {i + 1}
              </span>
              <span>{t(`new.next.${step}`)}</span>
            </li>
          ))}
        </ol>
      </section>
    </aside>
  )
}

export default function IdeaNew() {
  const { categories, goals, root } = useLoaderData<typeof loader>()
  const { t } = useTranslation("idea")
  const navigate = useNavigate()
  return (
    <div className="flex flex-col gap-6">
      <PageHeading title={t("new.title")} description={t("new.subtitle")} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <IdeaForm
          initial={EMPTY}
          categories={categories}
          goals={goals}
          root={root}
          submitLabel={t("new.submit")}
          cancelTo="/"
          withFiles
          withSimilar
          onSubmit={async (fields, files) => {
            const idea = await api.createIdea(fields)
            // The idea stands even if a file fails; say which.
            const failed = await attachFiles(idea.id, files)
            if (failed.length > 0) toast.warning(t("new.filesFailed", { count: failed.length, names: failed.map((f) => f.name).join(", ") }))
            else toast.success(t("new.posted"))
            navigate(`/ideas/${idea.id}`)
          }}
        />
        <Rail />
      </div>
    </div>
  )
}
