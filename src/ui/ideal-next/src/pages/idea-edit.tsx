import { useTranslation } from "react-i18next"
import { redirect, useLoaderData, useNavigate, type LoaderFunctionArgs } from "react-router"
import { toast } from "sonner"
import { api } from "@/api/ideal"
import { IdeaForm } from "@/components/idea/idea-form"
import { PageHeading } from "@/components/page-heading"
import { fromIdea } from "@/lib/idea-form"
import { orNotFound, requireIdParam } from "@/lib/loader"
import { odoOrg } from "@/odo/odo-org"

export async function loader({ params }: LoaderFunctionArgs) {
  const id = requireIdParam(params.id)
  const [idea, categories, goals, root] = await Promise.all([orNotFound(api.idea(id)), api.categories(true), api.goals(), odoOrg.tree()])
  // Its author once it's under review, or anyone else: the idea itself.
  if (!idea.can_edit) throw redirect(`/ideas/${id}`)
  const goalIds = new Set(idea.goals.map((g) => g.id))
  return {
    idea,
    root,
    // Retired ones only where the idea has them already (the API's rule).
    categories: categories.rows.filter((c) => c.is_active || c.id === idea.category.id),
    goals: goals.rows.filter((g) => g.is_active || goalIds.has(g.id)),
  }
}

export default function IdeaEdit() {
  const { idea, categories, goals, root } = useLoaderData<typeof loader>()
  const { t } = useTranslation("idea")
  const navigate = useNavigate()
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeading title={t("edit.title")} description={t("edit.subtitle", { title: idea.title })} />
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
