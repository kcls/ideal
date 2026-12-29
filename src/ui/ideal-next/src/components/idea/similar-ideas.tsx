import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router"
import { ExternalLinkIcon, SparklesIcon } from "lucide-react"
import { api, type SimilarIdea } from "@/api/ideal"
import { LIMITS } from "@/lib/idea-form"
import { isStage } from "@/lib/stages"

const DEBOUNCE_MS = 500

/**
 * Ideas whose titles are like the one being typed, so a colleague can support one
 * rather than post it again. They open in a new tab, so the draft stays put. Results
 * stay while the next lookup runs.
 */
export function SimilarIdeas({ title }: { title: string }) {
  const { t } = useTranslation("idea")
  const { t: tc } = useTranslation()
  const [rows, setRows] = useState<SimilarIdea[]>([])
  const query = title.trim()
  const long = [...query].length >= LIMITS.titleMin

  useEffect(() => {
    if (!long) return
    let live = true
    const timer = setTimeout(() => {
      // A hint, not a check: a failed lookup shows nothing new.
      api.similar(query).then((r) => live && setRows(r.rows), () => {})
    }, DEBOUNCE_MS)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [query, long])

  if (!long || rows.length === 0) return null
  return (
    <section aria-labelledby="similar-heading" aria-live="polite" className="flex flex-col gap-2 rounded-lg border border-brand/30 bg-brand-soft p-4">
      <h2 id="similar-heading" className="flex items-center gap-2 text-sm font-semibold">
        <SparklesIcon aria-hidden="true" className="size-4 text-brand-text" />
        {t("similar.title", { count: rows.length })}
      </h2>
      <p className="text-sm text-muted-foreground">{t("similar.hint")}</p>
      <ul className="flex flex-col gap-1">
        {rows.map((row) => (
          <li key={row.id}>
            <Link to={`/ideas/${row.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-text underline-offset-4 hover:underline">
              {row.title}
              <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
              <span className="sr-only">{t("similar.newTab")}</span>
            </Link>
            {isStage(row.stage) && <span className="ms-2 text-xs text-muted-foreground">{tc(`stages.${row.stage}`)}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}
