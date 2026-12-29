import { Loader2Icon, LockIcon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import {
  useLoaderData,
  useRevalidator,
  type LoaderFunctionArgs,
} from "react-router"

import { describeError } from "@/api/errors"
import { api } from "@/api/ideal"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { useFormat } from "@/hooks/use-format"
import { orRefused, requireIdParam } from "@/lib/loader"
import { initials } from "@/lib/people"

/** The API's limit on a message (review.rs MESSAGE_MAX). */
const MESSAGE_MAX = 4000

export async function loader({ params }: LoaderFunctionArgs) {
  const id = requireIdParam(params.id)
  const messages = await orRefused(api.messages(id))
  return { id, messages: messages.rows }
}

/**
 * The reviewers' private discussion: the routed departments' members and
 * directors, never the submitter.
 */
export function Component() {
  const { id, messages } = useLoaderData<typeof loader>()
  const { t } = useTranslation("review")
  const format = useFormat()
  const revalidator = useRevalidator()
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
      await api.postMessage(id, text)
      setBody("")
      await revalidator.revalidate()
    } catch (err) {
      setError(describeError(err))
    } finally {
      setPending(false)
    }
  }

  return (
    <section
      aria-labelledby="discussion-heading"
      className="flex flex-col gap-4 rounded-[20px] border bg-card p-5 shadow-card"
    >
      <div>
        <h2 id="discussion-heading" className="text-base font-extrabold">
          {t("discussion.title")}
        </h2>
        <p className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
          <LockIcon aria-hidden="true" className="size-3.5" />
          {t("discussion.intro")}
        </p>
      </div>
      {messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t("discussion.empty")}</p>
      ) : (
        <ol className="flex flex-col gap-4">
          {messages.map((m) => {
            const name = m.author.display_name ?? t("unknownPerson")
            return (
              <li
                key={m.id}
                className="flex gap-3 border-s-2 border-warning ps-3"
              >
                <span
                  aria-hidden="true"
                  className="flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold"
                >
                  {initials(name)}
                </span>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <p className="text-xs text-muted-foreground">
                    <span className="text-sm font-bold text-foreground">
                      {name}
                    </span>{" "}
                    <time dateTime={m.created_at}>
                      {format.dateTime(m.created_at)}
                    </time>
                  </p>
                  <p className="text-sm [overflow-wrap:anywhere] whitespace-pre-wrap text-body">
                    {m.body}
                  </p>
                </div>
              </li>
            )
          })}
        </ol>
      )}
      <form onSubmit={submit} className="flex flex-col gap-2">
        <label htmlFor="message" className="sr-only">
          {t("discussion.label")}
        </label>
        <Textarea
          id="message"
          value={body}
          rows={3}
          maxLength={MESSAGE_MAX}
          placeholder={t("discussion.placeholder")}
          onChange={(e) => setBody(e.target.value)}
        />
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <Button
          type="submit"
          className="self-end"
          disabled={pending || !body.trim()}
        >
          {pending && (
            <Loader2Icon data-icon="inline-start" className="animate-spin" />
          )}
          {t("discussion.post")}
        </Button>
      </form>
    </section>
  )
}
