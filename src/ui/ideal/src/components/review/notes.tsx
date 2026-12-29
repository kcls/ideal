import { Loader2Icon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { describeError } from "@/api/errors"
import { api, type ReviewDetail, type StatusNote } from "@/api/ideal"
import { useMe } from "@/auth/me"
import { ConfirmDialog } from "@/components/confirm-dialog"
import { FormError, ReviewCard } from "@/components/review/card"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useFormat } from "@/hooks/use-format"
import { isStage } from "@/lib/stages"

const NOTE_MAX = 2000

/**
 * Public notes: updates the workspace posts to the idea's public
 * progress (TODO Q28). Their authors and directors remove them.
 */
export function NotesCard({
  review,
  onDone,
}: {
  review: ReviewDetail
  onDone: () => void
}) {
  const { t } = useTranslation("review")
  const { t: tc } = useTranslation()
  const format = useFormat()
  const caller = useMe()?.user_uuid
  const [body, setBody] = useState("")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [removing, setRemoving] = useState<StatusNote | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return
    setPending(true)
    setError(null)
    try {
      await api.addNote(review.idea.id, body.trim())
      setBody("")
      toast.success(t("notes.added"))
      onDone()
    } catch (err) {
      setError(describeError(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <ReviewCard id="notes" title={t("notes.title")} intro={t("notes.intro")}>
      {review.notes.length > 0 && (
        <ol className="flex flex-col gap-3">
          {review.notes.map((n) => (
            <li key={n.id} className="flex items-start gap-2 border-s-2 ps-3">
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-body">
                  {n.body}
                </p>
                <p className="text-xs text-muted-foreground">
                  {n.author.display_name ?? t("unknownPerson")} ·{" "}
                  {format.date(n.created_at)}
                  {isStage(n.stage) && ` · ${tc(`stages.${n.stage}`)}`}
                </p>
              </div>
              {(n.author.uuid === caller || review.role.director) && (
                <Button
                  variant="ghost"
                  size="xs"
                  aria-label={t("notes.removeLabel", {
                    date: format.date(n.created_at),
                  })}
                  onClick={() => setRemoving(n)}
                >
                  {tc("actions.remove")}
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
      <form onSubmit={submit} className="flex flex-col gap-2">
        <label htmlFor="note-body" className="sr-only">
          {t("notes.label")}
        </label>
        <Textarea
          id="note-body"
          rows={3}
          maxLength={NOTE_MAX}
          value={body}
          placeholder={t("notes.placeholder")}
          onChange={(e) => setBody(e.target.value)}
        />
        <FormError error={error} />
        <Button
          type="submit"
          className="self-end"
          disabled={pending || !body.trim()}
        >
          {pending && (
            <Loader2Icon data-icon="inline-start" className="animate-spin" />
          )}
          {t("notes.add")}
        </Button>
      </form>
      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={t("notes.removeTitle")}
        description={t("notes.removeBody")}
        confirmLabel={tc("actions.remove")}
        destructive
        onConfirm={async () => {
          if (!removing) return
          try {
            await api.removeNote(removing.id)
            onDone()
          } catch (err) {
            toast.error(describeError(err))
          }
        }}
      />
    </ReviewCard>
  )
}
