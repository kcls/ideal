import { cn } from "cn"
import {
  EyeOffIcon,
  ExternalLinkIcon,
  PencilIcon,
  StarIcon,
  ThumbsUpIcon,
  UndoIcon,
} from "lucide-react"
import { useState, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import {
  Link,
  useLoaderData,
  useNavigate,
  useRevalidator,
  type LoaderFunctionArgs,
} from "react-router"
import { toast } from "sonner"

import { describeError } from "@/api/errors"
import { api, type IdeaDetail } from "@/api/ideal"
import { useCan } from "@/auth/me"
import { PERMS } from "@/auth/perms"
import { AttachmentList } from "@/components/attachments"
import { CommentThread } from "@/components/comment-thread"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { IdeaTimeline } from "@/components/idea-timeline"
import { ModerationDialog } from "@/components/moderation-dialog"
import { StageProgress } from "@/components/stage-progress"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { useFormat } from "@/hooks/use-format"
import { loadNamespaces } from "@/i18n"
import { orNotFound, requireIdParam } from "@/lib/loader"
import { isReason } from "@/lib/moderation"
import { isPathway } from "@/lib/moves"
import { isStage, TONE_CLASSES, toneOf } from "@/lib/stages"
import { webUrl } from "@/lib/urls"

export async function loader({ params }: LoaderFunctionArgs) {
  const id = requireIdParam(params.id)
  // Each call 404s for an idea the caller can't see, whichever answers
  // first: any of them is "not found".
  const [, idea, timeline, comments] = await Promise.all([
    loadNamespaces("idea"),
    orNotFound(api.idea(id)),
    orNotFound(api.timeline(id)),
    orNotFound(api.comments(id)),
  ])
  return {
    idea,
    timeline: timeline.rows,
    comments: comments.rows,
    // For "5 min. ago": the time the page loaded, so rendering is pure.
    now: new Date().toISOString(),
  }
}

/** A toggle the API keeps: support or follow, then reload the page's data. */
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
  const { t } = useTranslation("idea")
  return (
    <nav aria-label={t("breadcrumb")}>
      <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
        <li>
          <Link to="/" className="hover:text-foreground hover:underline">
            {t("home")}
          </Link>
        </li>
        <li aria-hidden="true">/</li>
        <li>
          <Link
            to={`/?category=${idea.category.id}`}
            className="hover:text-foreground hover:underline"
          >
            {idea.category.name}
          </Link>
        </li>
        <li aria-hidden="true">/</li>
        <li aria-current="page" className="min-w-0 truncate text-foreground">
          {idea.title}
        </li>
      </ol>
    </nav>
  )
}

/** What a moderator sees of a hidden idea, with the way back. */
function HiddenBanner({
  idea,
  onRestore,
}: {
  idea: IdeaDetail
  onRestore: () => void
}) {
  const { t } = useTranslation("idea")
  const format = useFormat()
  const m = idea.moderation
  if (!idea.hidden || !m) return null
  return (
    <Alert variant="destructive">
      <EyeOffIcon />
      <AlertTitle>{t("moderation.hiddenTitle")}</AlertTitle>
      <AlertDescription className="flex flex-col gap-2">
        <span>
          {t("moderation.hiddenBecause", {
            reason: isReason(m.reason)
              ? t(`moderation.reasons.${m.reason}`)
              : m.reason,
            name: m.hidden_by.display_name ?? t("unknownPerson"),
          })}{" "}
          {format.date(m.hidden_at)}
          {m.note && ` ${t("moderation.noteSaid", { note: m.note })}`}
        </span>
        <Button
          variant="outline"
          size="sm"
          className="self-start"
          onClick={onRestore}
        >
          <UndoIcon data-icon="inline-start" />
          {t("moderation.restoreAction")}
        </Button>
      </AlertDescription>
    </Alert>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs font-semibold text-muted-foreground">{label}</dt>
      <dd className="text-sm">{children}</dd>
    </div>
  )
}

/** The rail's facts about the idea. */
function Details({ idea }: { idea: IdeaDetail }) {
  const { t } = useTranslation("idea")
  const format = useFormat()
  const project = webUrl(idea.project_url)
  return (
    <section
      aria-labelledby="details-heading"
      className="flex flex-col gap-3 rounded-[20px] border bg-card p-5 shadow-card"
    >
      <h2 id="details-heading" className="text-base font-extrabold">
        {t("details.title")}
      </h2>
      <dl className="flex flex-col gap-3">
        <Detail label={t("details.category")}>{idea.category.name}</Detail>
        <Detail label={t("details.impact")}>
          {idea.impact.is_root
            ? t("details.systemWide")
            : (idea.impact.label ?? t("details.unknownPlace"))}
        </Detail>
        <Detail label={t("details.departments")}>
          {idea.departments.length > 0
            ? idea.departments.map((d) => d.name).join(", ")
            : t("details.notYet")}
        </Detail>
        <Detail label={t("details.manager")}>
          {idea.responsible_manager?.display_name ??
            (idea.responsible_manager
              ? t("unknownPerson")
              : t("details.notYet"))}
        </Detail>
        <Detail label={t("details.submitted")}>
          {format.date(idea.created_at)}
        </Detail>
        {isPathway(idea.implementation_path) && (
          <Detail label={t("details.pathway")}>
            {t(`pathways.${idea.implementation_path}`)}
          </Detail>
        )}
        {idea.est_start && (
          <Detail label={t("details.start")}>{idea.est_start}</Detail>
        )}
        {idea.est_completion && (
          <Detail label={t("details.completion")}>{idea.est_completion}</Detail>
        )}
        {idea.project_url && (
          <Detail label={t("details.project")}>
            {project ? (
              <a
                href={project}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 break-all text-link underline-offset-4 hover:underline"
              >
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

export function Component() {
  const { idea, timeline, comments, now } = useLoaderData<typeof loader>()
  const { t } = useTranslation("idea")
  const { t: tc } = useTranslation()
  const format = useFormat()
  const navigate = useNavigate()
  const revalidator = useRevalidator()
  const reload = () => void revalidator.revalidate()
  const canModerate = useCan(PERMS.MODERATE)
  const canWrite = useCan(PERMS.IDEA_WRITE)
  const [withdrawing, setWithdrawing] = useState(false)
  const [moderating, setModerating] = useState<"hide" | "restore" | null>(null)
  const [supportPending, toggleSupport] = useToggle(
    () => api.support(idea.id, !idea.supported),
    reload
  )
  const [followPending, toggleFollow] = useToggle(
    () => api.follow(idea.id, !idea.following),
    reload
  )
  const loadedAt = new Date(now)
  const stage = isStage(idea.stage) ? idea.stage : null
  const tone = stage ? TONE_CLASSES[toneOf(stage)] : null

  return (
    <div className="flex flex-col gap-5">
      <Breadcrumb idea={idea} />
      {canModerate && (
        <HiddenBanner idea={idea} onRestore={() => setModerating("restore")} />
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-5">
          <article
            aria-labelledby="idea-title"
            className="flex flex-col gap-4 rounded-[20px] border bg-card p-5 shadow-card sm:p-6"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="accent" className="font-bold">
                {idea.category.name}
              </Badge>
              {stage && tone && (
                <span
                  className={cn(
                    "inline-flex items-center gap-1.5 text-xs font-bold",
                    tone.text
                  )}
                >
                  <span
                    aria-hidden="true"
                    className={cn("size-2 rounded-full", tone.fill)}
                  />
                  {tc(`stages.${stage}`)}
                </span>
              )}
            </div>
            <h1
              id="idea-title"
              className="text-[26px] leading-tight font-extrabold tracking-tight [overflow-wrap:anywhere]"
            >
              {idea.title}
            </h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
              <p className="text-sm text-muted-foreground">
                {t("byline", {
                  name: idea.author.display_name ?? t("unknownPerson"),
                  date: format.date(idea.created_at),
                })}
              </p>
              <div className="flex flex-wrap gap-2 sm:ms-auto">
                {canWrite && (
                  <Button
                    variant={idea.supported ? "default" : "outline"}
                    aria-pressed={idea.supported}
                    disabled={supportPending}
                    onClick={() => void toggleSupport()}
                    className="rounded-full"
                  >
                    <ThumbsUpIcon
                      data-icon="inline-start"
                      className={cn(idea.supported && "fill-current")}
                    />
                    {t("support.label")}
                    <span className="ms-1 font-bold">
                      {format.count(idea.support_count)}
                      <span className="sr-only">
                        {" "}
                        {t("support.count", { count: idea.support_count })}
                      </span>
                    </span>
                  </Button>
                )}
                <Button
                  variant="outline"
                  aria-pressed={idea.following}
                  disabled={followPending}
                  onClick={() => void toggleFollow()}
                  className="rounded-full data-[pressed=true]:border-primary data-[pressed=true]:text-link"
                  data-pressed={idea.following}
                >
                  <StarIcon
                    data-icon="inline-start"
                    className={cn(idea.following && "fill-current")}
                  />
                  {t("follow.label")}
                </Button>
              </div>
            </div>
            {!canWrite && (
              <p className="text-sm text-muted-foreground">
                {t("support.countOnly", { count: idea.support_count })}
              </p>
            )}
            <p className="text-[15px] font-semibold [overflow-wrap:anywhere] text-body">
              {idea.summary}
            </p>
            {idea.details && (
              <p className="[overflow-wrap:anywhere] whitespace-pre-wrap text-body">
                {idea.details}
              </p>
            )}
            {(idea.problem_opportunity ||
              idea.beneficiary ||
              idea.goals.length > 0) && (
              <dl className="flex flex-col gap-3 rounded-2xl bg-muted p-4">
                {idea.problem_opportunity && (
                  <Detail label={t("form.problem")}>
                    <span className="[overflow-wrap:anywhere] whitespace-pre-wrap">
                      {idea.problem_opportunity}
                    </span>
                  </Detail>
                )}
                {idea.beneficiary && (
                  <Detail label={t("form.beneficiary")}>
                    {idea.beneficiary}
                  </Detail>
                )}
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
            <AttachmentList
              ideaId={idea.id}
              attachments={idea.attachments}
              canEdit={idea.can_edit}
              onChanged={reload}
            />
          </article>
          {timeline.length > 0 && <IdeaTimeline entries={timeline} />}
          <CommentThread
            ideaId={idea.id}
            comments={comments}
            now={loadedAt}
            onChanged={reload}
          />
        </div>
        <aside className="flex flex-col gap-5" aria-label={t("rail")}>
          {stage && (
            <StageProgress
              stage={stage}
              enteredAt={idea.stage_entered_at}
              nextStepOn={idea.next_step_on}
            />
          )}
          <Details idea={idea} />
          {(idea.can_edit || idea.can_withdraw || canModerate) && (
            <section
              aria-labelledby="actions-heading"
              className="flex flex-col gap-2 rounded-[20px] border bg-card p-5 shadow-card"
            >
              <h2
                id="actions-heading"
                className="mb-1 text-base font-extrabold"
              >
                {t("actions.title")}
              </h2>
              {idea.can_edit && (
                <Button asChild variant="outline" className="justify-start">
                  <Link to={`/ideas/${idea.id}/edit`}>
                    <PencilIcon data-icon="inline-start" />
                    {t("actions.edit")}
                  </Link>
                </Button>
              )}
              {idea.can_withdraw && (
                <Button
                  variant="outline"
                  className="justify-start"
                  onClick={() => setWithdrawing(true)}
                >
                  <UndoIcon data-icon="inline-start" />
                  {t("actions.withdraw")}
                </Button>
              )}
              {canModerate && (
                <Button
                  variant={idea.hidden ? "outline" : "destructive"}
                  className="justify-start"
                  onClick={() =>
                    setModerating(idea.hidden ? "restore" : "hide")
                  }
                >
                  <EyeOffIcon data-icon="inline-start" />
                  {idea.hidden
                    ? t("moderation.restoreAction")
                    : t("moderation.hideIdea")}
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
      {moderating && (
        <ModerationDialog
          open
          onOpenChange={(open) => !open && setModerating(null)}
          mode={moderating}
          target="idea"
          onHide={async ({ reason, note, notifyAuthor }) => {
            await api.hideIdea({
              id: idea.id,
              reason,
              note,
              notify_author: notifyAuthor,
            })
            toast.success(t("moderation.hide.done.idea"))
            reload()
          }}
          onRestore={async (note) => {
            await api.restoreIdea(idea.id, note)
            toast.success(t("moderation.restore.done.idea"))
            reload()
          }}
        />
      )}
    </div>
  )
}
