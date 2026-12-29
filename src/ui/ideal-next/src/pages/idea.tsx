import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { Link, useLoaderData, useNavigate, useRevalidator, type LoaderFunctionArgs } from "react-router"
import { toast } from "sonner"
import { ExternalLinkIcon, PencilIcon, StarIcon, ThumbsUpIcon, UndoIcon } from "lucide-react"
import { describeError } from "@/api/errors"
import { api, type IdeaDetail } from "@/api/ideal"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { AttachmentList } from "@/components/idea/attachments"
import { CommentThread } from "@/components/idea/comment-thread"
import { IdeaTimeline } from "@/components/idea/idea-timeline"
import { StageProgress } from "@/components/idea/stage-progress"
import { StageLabel } from "@/components/idea/stage-stepper"
import { PageHeading } from "@/components/page-heading"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { orNotFound, requireIdParam } from "@/lib/loader"
import { PERMS } from "@/lib/perms"
import { isStage } from "@/lib/stages"
import { webUrl } from "@/lib/urls"
import { useFormat } from "@/lib/use-format"
import { cn } from "@/lib/utils"
import { isPathway } from "@/lib/workflow"
import { usePerm } from "@/odo/permissions"

export async function loader({ params }: LoaderFunctionArgs) {
  const id = requireIdParam(params.id)
  // Each call 404s for an idea the caller can't see, whichever answers first.
  const [idea, timeline, comments] = await Promise.all([orNotFound(api.idea(id)), orNotFound(api.timeline(id)), orNotFound(api.comments(id))])
  return {
    idea,
    timeline: timeline.rows,
    comments: comments.rows,
    // For "5 min. ago": the time the page loaded, so rendering is pure.
    now: new Date().toISOString(),
  }
}

/** Support or follow: the API keeps it, then the page's data reloads. */
function useToggle(call: () => Promise<unknown>, reload: () => void) {
  const [pending, setPending] = useState(false)
  const run = async () => {
    setPending(true)
    try {
      await call()
      reload()
    } catch (e) {
      toast.error(describeError(e))
    } finally {
      setPending(false)
    }
  }
  return [pending, run] as const
}

function Breadcrumb({ idea }: { idea: IdeaDetail }) {
  const { t } = useTranslation("nav")
  return (
    <nav aria-label={t("breadcrumb")}>
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        <li>
          <Link to="/" className="hover:text-foreground hover:underline underline-offset-4">
            {t("ideas")}
          </Link>
        </li>
        <li aria-hidden="true">/</li>
        <li>
          <Link to={`/?category=${idea.category.id}`} className="hover:text-foreground hover:underline underline-offset-4">
            {idea.category.name}
          </Link>
        </li>
      </ol>
    </nav>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}

/** The rail's facts about the idea. */
function Details({ idea }: { idea: IdeaDetail }) {
  const { t } = useTranslation("idea")
  const { t: tc } = useTranslation()
  const format = useFormat()
  const project = webUrl(idea.project_url)
  return (
    <section aria-labelledby="details-heading" className="flex flex-col gap-3 rounded-xl border bg-card p-5">
      <h2 id="details-heading" className="font-semibold">
        {t("details.title")}
      </h2>
      <dl className="flex flex-col gap-3">
        <Detail label={t("details.category")}>{idea.category.name}</Detail>
        <Detail label={t("details.impact")}>{idea.impact.is_root ? t("details.systemWide") : (idea.impact.label ?? t("details.unknownPlace"))}</Detail>
        <Detail label={t("details.departments")}>{idea.departments.length > 0 ? idea.departments.map((d) => d.name).join(", ") : t("details.notYet")}</Detail>
        <Detail label={t("details.manager")}>
          {idea.responsible_manager?.display_name ?? (idea.responsible_manager ? tc("unknownPerson") : t("details.notYet"))}
        </Detail>
        <Detail label={t("details.submitted")}>{format.date(idea.created_at)}</Detail>
        {isPathway(idea.implementation_path) && <Detail label={t("details.pathway")}>{t(`pathways.${idea.implementation_path}`)}</Detail>}
        {idea.est_start && <Detail label={t("details.start")}>{idea.est_start}</Detail>}
        {idea.est_completion && <Detail label={t("details.completion")}>{idea.est_completion}</Detail>}
        {idea.project_url && (
          <Detail label={t("details.project")}>
            {project ? (
              <a href={project} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 break-all text-brand-text underline-offset-4 hover:underline">
                {t("details.projectLink")}
                <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
                <span className="sr-only">{t("similar.newTab")}</span>
              </a>
            ) : (
              <span className="break-all">{idea.project_url}</span>
            )}
          </Detail>
        )}
      </dl>
    </section>
  )
}

/** An idea: what it is, where it's got to, its files and its discussion. */
export default function Idea() {
  const { idea, timeline, comments, now } = useLoaderData<typeof loader>()
  const { t } = useTranslation("idea")
  const format = useFormat()
  const navigate = useNavigate()
  const revalidator = useRevalidator()
  const reload = () => void revalidator.revalidate()
  const canWrite = usePerm(PERMS.IDEA_WRITE, "root")
  const [withdrawing, setWithdrawing] = useState(false)
  const [supportPending, toggleSupport] = useToggle(() => api.support(idea.id, !idea.supported), reload)
  const [followPending, toggleFollow] = useToggle(() => api.follow(idea.id, !idea.following), reload)
  const stage = isStage(idea.stage) ? idea.stage : null

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <Breadcrumb idea={idea} />
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="info">{idea.category.name}</Badge>
          {stage && <StageLabel stage={stage} />}
        </div>
        <PageHeading title={<span className="[overflow-wrap:anywhere]">{idea.title}</span>} description={t("byline", { name: idea.author.display_name ?? t("unknownPerson"), date: format.date(idea.created_at) })}>
          <div className="flex flex-wrap gap-2">
            {canWrite ? (
              <Button variant={idea.supported ? "default" : "outline"} aria-pressed={idea.supported} disabled={supportPending} onClick={() => void toggleSupport()}>
                <ThumbsUpIcon aria-hidden="true" className={cn(idea.supported && "fill-current")} />
                {t("support.label")}
                <span className="font-semibold tabular-nums">
                  {format.count(idea.support_count)}
                  <span className="sr-only"> {t("support.count", { count: idea.support_count })}</span>
                </span>
              </Button>
            ) : (
              <p className="self-center text-sm text-muted-foreground">{t("support.countOnly", { count: idea.support_count })}</p>
            )}
            <Button variant="outline" aria-pressed={idea.following} disabled={followPending} onClick={() => void toggleFollow()} className={cn(idea.following && "border-primary text-brand-text")}>
              <StarIcon aria-hidden="true" className={cn(idea.following && "fill-current")} />
              {t("follow.label")}
            </Button>
          </div>
        </PageHeading>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <article aria-label={t("about")} className="flex flex-col gap-4 rounded-xl border bg-card p-5 sm:p-6">
            <p className="font-medium [overflow-wrap:anywhere]">{idea.summary}</p>
            {idea.details && <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{idea.details}</p>}
            {(idea.problem_opportunity || idea.beneficiary || idea.goals.length > 0) && (
              <dl className="flex flex-col gap-3 rounded-lg bg-muted p-4">
                {idea.problem_opportunity && (
                  <Detail label={t("form.problem")}>
                    <span className="whitespace-pre-wrap [overflow-wrap:anywhere]">{idea.problem_opportunity}</span>
                  </Detail>
                )}
                {idea.beneficiary && <Detail label={t("form.beneficiary")}>{idea.beneficiary}</Detail>}
                {idea.goals.length > 0 && (
                  <Detail label={t("form.goals")}>
                    <span className="flex flex-wrap gap-1.5">
                      {idea.goals.map((g) => (
                        <Badge key={g.id} variant="outline" className="bg-card">
                          {g.label}
                        </Badge>
                      ))}
                    </span>
                  </Detail>
                )}
              </dl>
            )}
            <AttachmentList ideaId={idea.id} attachments={idea.attachments} canEdit={idea.can_edit} onChanged={reload} />
          </article>
          {timeline.length > 0 && <IdeaTimeline entries={timeline} />}
          <CommentThread ideaId={idea.id} comments={comments} now={new Date(now)} canWrite={canWrite} onChanged={reload} />
        </div>
        <aside className="flex flex-col gap-6" aria-label={t("rail")}>
          {stage && <StageProgress stage={stage} enteredAt={idea.stage_entered_at} nextStepOn={idea.next_step_on} />}
          <Details idea={idea} />
          {(idea.can_edit || idea.can_withdraw) && (
            <section aria-labelledby="actions-heading" className="flex flex-col gap-2 rounded-xl border bg-card p-5">
              <h2 id="actions-heading" className="mb-1 font-semibold">
                {t("actions.title")}
              </h2>
              {idea.can_edit && (
                <Button asChild variant="outline" className="justify-start">
                  <Link to={`/ideas/${idea.id}/edit`}>
                    <PencilIcon aria-hidden="true" />
                    {t("actions.edit")}
                  </Link>
                </Button>
              )}
              {idea.can_withdraw && (
                <Button variant="outline" className="justify-start" onClick={() => setWithdrawing(true)}>
                  <UndoIcon aria-hidden="true" />
                  {t("actions.withdraw")}
                </Button>
              )}
            </section>
          )}
        </aside>
      </div>
      <ConfirmDialog
        open={withdrawing}
        onOpenChange={setWithdrawing}
        title={t("withdraw.title")}
        description={t("withdraw.body")}
        confirmLabel={t("withdraw.confirm")}
        destructive
        onConfirm={async () => {
          try {
            await api.withdrawIdea(idea.id)
            toast.success(t("withdraw.done"))
            navigate("/")
          } catch (e) {
            toast.error(describeError(e))
          }
        }}
      />
    </div>
  )
}
