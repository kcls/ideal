import { LightbulbIcon } from "lucide-react"
import { useTranslation } from "react-i18next"
import { useLoaderData, useNavigate } from "react-router"
import { toast } from "sonner"

import { api } from "@/api/ideal"
import { orgTree } from "@/api/org"
import { attachFiles } from "@/components/attachments"
import { IdeaForm } from "@/components/idea-form"
import { loadNamespaces } from "@/i18n"
import { EMPTY } from "@/lib/idea-form"

export async function loader() {
  const [, categories, goals, root] = await Promise.all([
    loadNamespaces("idea"),
    api.categories(),
    api.goals(),
    orgTree(),
  ])
  return {
    categories: categories.rows,
    goals: goals.rows.filter((g) => g.is_active),
    root,
  }
}

/** The prototype's tips and next steps, beside the form. */
function Rail() {
  const { t } = useTranslation("idea")
  const steps = ["support", "feasibility", "panel"] as const
  return (
    <aside className="flex flex-col gap-4">
      <section
        aria-labelledby="tips-heading"
        className="rounded-[20px] bg-panel p-5 text-panel-foreground"
      >
        <h2
          id="tips-heading"
          className="mb-3 flex items-center gap-2 text-base font-extrabold"
        >
          <LightbulbIcon aria-hidden="true" className="size-4" />
          {t("new.tips.title")}
        </h2>
        <ul className="flex list-disc flex-col gap-2 ps-5 text-sm text-panel-foreground/85">
          <li>{t("new.tips.problem")}</li>
          <li>{t("new.tips.specific")}</li>
          <li>{t("new.tips.one")}</li>
          <li>{t("new.tips.similar")}</li>
        </ul>
      </section>
      <section
        aria-labelledby="next-heading"
        className="rounded-[20px] border bg-card p-5 shadow-card"
      >
        <h2 id="next-heading" className="mb-3 text-base font-extrabold">
          {t("new.next.title")}
        </h2>
        <ol className="flex flex-col gap-3 text-sm">
          {steps.map((step, i) => (
            <li key={step} className="flex gap-3">
              <span
                aria-hidden="true"
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-foreground"
              >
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

export function Component() {
  const { categories, goals, root } = useLoaderData<typeof loader>()
  const { t } = useTranslation("idea")
  const navigate = useNavigate()
  return (
    <div className="mx-auto flex max-w-[1100px] flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-[26px] font-extrabold tracking-tight">
          {t("new.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("new.subtitle")}</p>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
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
            if (failed.length > 0) {
              toast.warning(
                t("new.filesFailed", {
                  count: failed.length,
                  names: failed.map((f) => f.name).join(", "),
                })
              )
            } else {
              toast.success(t("new.posted"))
            }
            navigate(`/ideas/${idea.id}`)
          }}
        />
        <Rail />
      </div>
    </div>
  )
}
