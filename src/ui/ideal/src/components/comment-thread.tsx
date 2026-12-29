import { cn } from "cn"
import { EyeOffIcon, Loader2Icon } from "lucide-react"
import { useId, useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { describeError } from "@/api/errors"
import { api, type Comment } from "@/api/ideal"
import { useCan } from "@/auth/me"
import { PERMS } from "@/auth/perms"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { ModerationDialog } from "@/components/moderation-dialog"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useFormat } from "@/hooks/use-format"
import { COMMENT_MAX, threads, visibleCount } from "@/lib/comments"
import { isReason } from "@/lib/moderation"
import { initials } from "@/lib/people"

/** A comment box: a new comment, or a reply to `parentId`. */
function Composer({
  ideaId,
  parentId,
  label,
  onPosted,
  onCancel,
}: {
  ideaId: number
  parentId: number | null
  label: string
  onPosted: () => void
  onCancel?: () => void
}) {
  const { t } = useTranslation("idea")
  const { t: tc } = useTranslation()
  const id = useId()
  const [body, setBody] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const text = body.trim()
    if (!text) return
    setPending(true)
    setError(null)
    try {
      await api.createComment(ideaId, text, parentId)
      setBody("")
      onPosted()
    } catch (err) {
      setError(describeError(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <Textarea
        id={id}
        value={body}
        placeholder={label}
        maxLength={COMMENT_MAX}
        rows={parentId ? 2 : 3}
        autoFocus={parentId !== null}
        onChange={(e) => setBody(e.target.value)}
        className="bg-card"
      />
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {tc("actions.cancel")}
          </Button>
        )}
        <Button type="submit" disabled={pending || !body.trim()}>
          {pending && (
            <Loader2Icon data-icon="inline-start" className="animate-spin" />
          )}
          {parentId ? t("comments.reply") : t("comments.post")}
        </Button>
      </div>
    </form>
  )
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-bold text-accent-foreground"
    >
      {initials(name)}
    </span>
  )
}

/** One comment, with what the viewer may do to it. */
function CommentItem({
  comment,
  ideaId,
  now,
  canReply,
  onChanged,
}: {
  comment: Comment
  ideaId: number
  now: Date
  canReply: boolean
  onChanged: () => void
}) {
  const { t } = useTranslation("idea")
  const { t: tc } = useTranslation()
  const format = useFormat()
  const canWrite = useCan(PERMS.IDEA_WRITE)
  const canModerate = useCan(PERMS.MODERATE)
  const [mode, setMode] = useState<"view" | "edit" | "reply">("view")
  const [draft, setDraft] = useState("")
  const [saving, setSaving] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [moderating, setModerating] = useState<"hide" | "restore" | null>(null)
  const editId = useId()

  // Deleted, or hidden from this viewer: a placeholder keeps the thread.
  if (comment.deleted || comment.body == null) {
    return (
      <p className="py-1 text-sm text-muted-foreground italic">
        {comment.deleted
          ? t("comments.deleted")
          : t("comments.hiddenPlaceholder")}
      </p>
    )
  }

  const name = comment.author?.display_name ?? t("unknownPerson")
  const moderation = comment.moderation
  const saveEdit = async (e: FormEvent) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    setSaving(true)
    setEditError(null)
    try {
      await api.updateComment(comment.id, text)
      setMode("view")
      onChanged()
    } catch (err) {
      setEditError(describeError(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <article
      aria-label={t("comments.by", { name })}
      className={cn("flex gap-3", comment.hidden && "opacity-80")}
    >
      <Avatar name={name} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="text-sm font-bold text-foreground">{name}</span>
          <time
            dateTime={comment.created_at}
            title={format.dateTime(comment.created_at)}
          >
            {format.ago(comment.created_at, now)}
          </time>
          {comment.edited_at && <span>{t("comments.edited")}</span>}
          {comment.hidden && (
            <Badge variant="destructive">
              <EyeOffIcon data-icon="inline-start" />
              {t("comments.hidden")}
            </Badge>
          )}
        </div>
        {moderation && (
          <p className="text-xs text-destructive">
            {t("moderation.hiddenBecause", {
              reason: isReason(moderation.reason)
                ? t(`moderation.reasons.${moderation.reason}`)
                : moderation.reason,
              name: moderation.hidden_by.display_name ?? t("unknownPerson"),
            })}
            {moderation.note &&
              ` ${t("moderation.noteSaid", { note: moderation.note })}`}
          </p>
        )}
        {mode === "edit" ? (
          <form onSubmit={saveEdit} className="flex flex-col gap-2">
            <label htmlFor={editId} className="sr-only">
              {t("comments.editLabel")}
            </label>
            <Textarea
              id={editId}
              value={draft}
              maxLength={COMMENT_MAX}
              autoFocus
              onChange={(e) => setDraft(e.target.value)}
            />
            {editError && (
              <p role="alert" className="text-sm text-destructive">
                {editError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setMode("view")}
              >
                {tc("actions.cancel")}
              </Button>
              <Button type="submit" disabled={saving || !draft.trim()}>
                {tc("actions.save")}
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-body">
            {comment.body}
          </p>
        )}
        {mode !== "edit" && (
          <div className="-ms-2 flex flex-wrap items-center">
            {canReply && canWrite && !comment.hidden && (
              <Button
                variant="ghost"
                size="xs"
                aria-label={t("comments.replyTo", { name })}
                aria-expanded={mode === "reply"}
                onClick={() => setMode(mode === "reply" ? "view" : "reply")}
              >
                {t("comments.reply")}
              </Button>
            )}
            {comment.can_edit && !comment.hidden && (
              <Button
                variant="ghost"
                size="xs"
                aria-label={t("comments.editYours")}
                onClick={() => {
                  setDraft(comment.body ?? "")
                  setEditError(null)
                  setMode("edit")
                }}
              >
                {tc("actions.edit")}
              </Button>
            )}
            {comment.can_edit && (
              <Button
                variant="ghost"
                size="xs"
                aria-label={t("comments.deleteYours")}
                onClick={() => setDeleting(true)}
              >
                {tc("actions.delete")}
              </Button>
            )}
            {canModerate && (
              <Button
                variant="ghost"
                size="xs"
                aria-label={
                  comment.hidden
                    ? t("comments.restoreBy", { name })
                    : t("comments.hideBy", { name })
                }
                onClick={() =>
                  setModerating(comment.hidden ? "restore" : "hide")
                }
              >
                {comment.hidden
                  ? t("moderation.restoreAction")
                  : t("moderation.hideAction")}
              </Button>
            )}
          </div>
        )}
        {mode === "reply" && (
          <Composer
            ideaId={ideaId}
            parentId={comment.id}
            label={t("comments.replyPlaceholder")}
            onCancel={() => setMode("view")}
            onPosted={() => {
              setMode("view")
              onChanged()
            }}
          />
        )}
      </div>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={t("comments.deleteTitle")}
        description={t("comments.deleteBody")}
        confirmLabel={tc("actions.delete")}
        destructive
        onConfirm={async () => {
          try {
            await api.deleteComment(comment.id)
            toast.success(t("comments.deletedToast"))
            onChanged()
          } catch (err) {
            toast.error(describeError(err))
          }
        }}
      />
      {moderating && (
        <ModerationDialog
          open
          onOpenChange={(open) => !open && setModerating(null)}
          mode={moderating}
          target="comment"
          onHide={async ({ reason, note, notifyAuthor }) => {
            await api.hideComment({
              id: comment.id,
              reason,
              note,
              notify_author: notifyAuthor,
            })
            toast.success(t("moderation.hide.done.comment"))
            onChanged()
          }}
          onRestore={async (note) => {
            await api.restoreComment(comment.id, note)
            toast.success(t("moderation.restore.done.comment"))
            onChanged()
          }}
        />
      )}
    </article>
  )
}

/** The idea's discussion: a composer, then the threads. */
export function CommentThread({
  ideaId,
  comments,
  now,
  onChanged,
}: {
  ideaId: number
  comments: Comment[]
  now: Date
  onChanged: () => void
}) {
  const { t } = useTranslation("idea")
  const canWrite = useCan(PERMS.IDEA_WRITE)
  const list = threads(comments)
  return (
    <section
      aria-labelledby="discussion-heading"
      className="flex flex-col gap-4 rounded-[20px] border bg-card p-5 shadow-card"
    >
      <h2 id="discussion-heading" className="text-base font-extrabold">
        {t("comments.title", { count: visibleCount(comments) })}
      </h2>
      {canWrite && (
        <Composer
          ideaId={ideaId}
          parentId={null}
          label={t("comments.placeholder")}
          onPosted={onChanged}
        />
      )}
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("comments.empty")}</p>
      ) : (
        <ol className="flex flex-col gap-5">
          {list.map(({ comment, replies }) => (
            <li key={comment.id} className="flex flex-col gap-3">
              <CommentItem
                comment={comment}
                ideaId={ideaId}
                now={now}
                canReply={comment.parent_id == null}
                onChanged={onChanged}
              />
              {replies.length > 0 && (
                <ol className="ms-4 flex flex-col gap-3 border-s ps-6">
                  {replies.map((reply) => (
                    <li key={reply.id}>
                      <CommentItem
                        comment={reply}
                        ideaId={ideaId}
                        now={now}
                        canReply={false}
                        onChanged={onChanged}
                      />
                    </li>
                  ))}
                </ol>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
