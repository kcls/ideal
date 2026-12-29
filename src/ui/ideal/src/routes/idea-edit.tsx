import { useTranslation } from "react-i18next"
import {
  redirect,
  useLoaderData,
  useNavigate,
  type LoaderFunctionArgs,
} from "react-router"
import { toast } from "sonner"

import { api } from "@/api/ideal"
import { orgTree } from "@/api/org"
import { IdeaForm } from "@/components/idea-form"
import { loadNamespaces } from "@/i18n"
import { fromIdea } from "@/lib/idea-form"
import { orNotFound, requireIdParam } from "@/lib/loader"

export async function loader({ params }: LoaderFunctionArgs) {
  const id = requireIdParam(params.id)
  const [, idea, categories, goals, root] = await Promise.all([
    loadNamespaces("idea"),
    orNotFound(api.idea(id)),
    api.categories(true),
    api.goals(),
    orgTree(),
  ])
  // Its author once it's under review, or anyone else: the idea itself.
  if (!idea.can_edit) throw redirect(`/ideas/${id}`)
  const goalIds = new Set(idea.goals.map((g) => g.id))
  return {
    idea,
    root,
    // Retired ones only where the idea has them already (the API's rule).
    categories: categories.rows.filter(
      (c) => c.is_active || c.id === idea.category.id
    ),
    goals: goals.rows.filter((g) => g.is_active || goalIds.has(g.id)),
  }
}

export function Component() {
  const { idea, categories, goals, root } = useLoaderData<typeof loader>()
  const { t } = useTranslation("idea")
  const navigate = useNavigate()
  return (
    <div className="mx-auto flex max-w-[800px] flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-[26px] font-extrabold tracking-tight">
          {t("edit.title")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("edit.subtitle", { title: idea.title })}
        </p>
      </header>
      <IdeaForm
        initial={fromIdea(idea)}
        categories={categories}
        goals={goals}
        root={root}
        submitLabel={t("edit.submit")}
        cancelTo={`/ideas/${idea.id}`}
        withFiles={false}
        withSimilar={false}
        onSubmit={async (fields) => {
          await api.updateIdea(idea.id, idea.updated_at, fields)
          toast.success(t("edit.saved"))
          navigate(`/ideas/${idea.id}`)
        }}
      />
    </div>
  )
}
