import { useId, useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"
import { describeError } from "@/api/errors"
import { api, type Comment } from "@/api/ideal"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Textarea } from "@/components/ui/textarea"
import { COMMENT_MAX, threads, visibleCount } from "@/lib/comments"
import { useFormat } from "@/lib/use-format"
import { initials } from "@/lib/utils"

/** A comment box: a new comment, or a reply to `parentId`. */
function Composer({ ideaId, parentId, label, onPosted, onCancel }: { ideaId: number; parentId: number | null; label: string; onPosted: () => void; onCancel?: () => void }) {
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
      <Textarea id={id} value={body} placeholder={label} maxLength={COMMENT_MAX} rows={parentId ? 2 : 3} autoFocus={parentId !== null} onChange={(e) => setBody(e.target.value)} />
      {error && (
        <p role="alert" className="text-sm text-destructive-text">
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
          {pending && <Spinner />}
          {parentId ? t("comments.reply") : t("comments.post")}
        </Button>
      </div>
    </form>
  )
}

/** One comment, with what the viewer may do to it. */
function CommentItem({ comment, ideaId, now, canReply, onChanged }: { comment: Comment; ideaId: number; now: Date; canReply: boolean; onChanged: () => void }) {
  const { t } = useTranslation("idea")
  const { t: tc } = useTranslation()
  const format = useFormat()
  const [mode, setMode] = useState<"view" | "edit" | "reply">("view")
  const [draft, setDraft] = useState("")
  const [saving, setSaving] = useState(false)
  const [editError, setEditError] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const editId = useId()

  // Deleted, or hidden by a moderator: a placeholder keeps the thread's shape.
  if (comment.deleted || comment.body == null) {
    return <p className="py-1 text-sm text-muted-foreground italic">{comment.deleted ? t("comments.deleted") : t("comments.hiddenPlaceholder")}</p>
  }

  const name = comment.author?.display_name ?? tc("unknownPerson")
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
    <article aria-label={t("comments.by", { name })} className="flex gap-3">
      <Avatar className="size-8">
        <AvatarFallback className="bg-muted text-xs font-semibold">{initials(name)}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <span className="text-sm font-semibold text-foreground">{name}</span>
          <time dateTime={comment.created_at} title={format.dateTime(comment.created_at)}>
            {format.ago(comment.created_at, now)}
          </time>
          {comment.edited_at && <span>{t("comments.edited")}</span>}
        </div>
        {mode === "edit" ? (
          <form onSubmit={saveEdit} className="flex flex-col gap-2">
            <label htmlFor={editId} className="sr-only">
              {t("comments.editLabel")}
            </label>
            <Textarea id={editId} value={draft} maxLength={COMMENT_MAX} autoFocus onChange={(e) => setDraft(e.target.value)} />
            {editError && (
              <p role="alert" className="text-sm text-destructive-text">
                {editError}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setMode("view")}>
                {tc("actions.cancel")}
              </Button>
              <Button type="submit" disabled={saving || !draft.trim()}>
                {saving && <Spinner />}
                {tc("actions.save")}
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{comment.body}</p>
        )}
        {mode !== "edit" && (canReply || comment.can_edit) && (
          <div className="-ms-2 flex flex-wrap items-center">
            {canReply && (
              <Button variant="ghost" size="xs" aria-label={t("comments.replyTo", { name })} aria-expanded={mode === "reply"} onClick={() => setMode(mode === "reply" ? "view" : "reply")}>
                {t("comments.reply")}
              </Button>
            )}
            {comment.can_edit && (
              <>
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
                <Button variant="ghost" size="xs" aria-label={t("comments.deleteYours")} onClick={() => setDeleting(true)}>
                  {tc("actions.delete")}
                </Button>
              </>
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
    </article>
  )
}

/** The idea's discussion: a composer for those who may write, then the threads, one reply level deep. */
export function CommentThread({ ideaId, comments, now, canWrite, onChanged }: { ideaId: number; comments: Comment[]; now: Date; canWrite: boolean; onChanged: () => void }) {
  const { t } = useTranslation("idea")
  const list = threads(comments)
  return (
    <section aria-labelledby="discussion-heading" className="flex flex-col gap-4 rounded-xl border bg-card p-5">
      <h2 id="discussion-heading" className="font-semibold">
        {t("comments.title", { count: visibleCount(comments) })}
      </h2>
      {canWrite && <Composer ideaId={ideaId} parentId={null} label={t("comments.placeholder")} onPosted={onChanged} />}
      {list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("comments.empty")}</p>
      ) : (
        <ol className="flex flex-col gap-5">
          {list.map(({ comment, replies }) => (
            <li key={comment.id} className="flex flex-col gap-3">
              <CommentItem comment={comment} ideaId={ideaId} now={now} canReply={canWrite && comment.parent_id == null} onChanged={onChanged} />
              {replies.length > 0 && (
                <ol className="ms-4 flex flex-col gap-3 border-s ps-6">
                  {replies.map((reply) => (
                    <li key={reply.id}>
                      <CommentItem comment={reply} ideaId={ideaId} now={now} canReply={false} onChanged={onChanged} />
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
