import { useTranslation } from "react-i18next"
import { Link } from "react-router"
import { Building2Icon, MessageSquareIcon, ThumbsUpIcon } from "lucide-react"
import type { IdeaSummary } from "@/api/ideal"
import { Badge } from "@/components/ui/badge"
import { CoverImage } from "@/components/idea/cover-image"
import { StageStepper } from "@/components/idea/stage-stepper"
import { isStage } from "@/lib/stages"
import { useFormat } from "@/lib/use-format"
import { cn } from "@/lib/utils"

/**
 * An idea in the feed (TODO Q37): category, author and age; the title and summary;
 * comments, supporters, the reviewing department and the stage; the category's cover.
 * The title's link stretches over the card, so the whole card opens the idea while it
 * stays one link for keyboards and screen readers.
 */
export function IdeaCard({ idea, now }: { idea: IdeaSummary; now: Date }) {
  const { t } = useTranslation("feed")
  const format = useFormat()
  const [department, ...moreDepartments] = idea.departments
  const titleId = `idea-${idea.id}-title`
  return (
    <article
      aria-labelledby={titleId}
      className="relative flex gap-4 rounded-xl border bg-card p-4 shadow-xs transition-shadow focus-within:ring-[3px] focus-within:ring-ring hover:shadow-md sm:p-5"
    >
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <Badge variant="info">{idea.category.name}</Badge>
          <span>{idea.author.display_name ?? t("card.unknownAuthor")}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={idea.created_at} title={format.dateTime(idea.created_at)}>
            {format.ago(idea.created_at, now)}
          </time>
        </div>
        <h2 id={titleId} className="text-base leading-snug font-semibold [overflow-wrap:anywhere]">
          <Link to={`/ideas/${idea.id}`} className="outline-none after:absolute after:inset-0 after:rounded-xl">
            {idea.title}
          </Link>
        </h2>
        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground [overflow-wrap:anywhere]">{idea.summary}</p>
        <ul className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground [&_svg]:size-3.5">
          <li className="inline-flex items-center gap-1.5">
            <MessageSquareIcon aria-hidden="true" />
            {t("card.comments", { count: idea.comment_count })}
          </li>
          <li className={cn("inline-flex items-center gap-1.5", idea.supported && "font-semibold text-brand-text")}>
            <ThumbsUpIcon aria-hidden="true" className={cn(idea.supported && "fill-current")} />
            {t("card.supporters", { count: idea.support_count })}
            {idea.supported && <span className="sr-only">, {t("card.supported")}</span>}
          </li>
          {department && (
            <li className="inline-flex items-center gap-1.5">
              <Building2Icon aria-hidden="true" />
              <span className="sr-only">{t("card.departments")}: </span>
              {department.name}
              {moreDepartments.length > 0 && (
                <>
                  <span aria-hidden="true">+{moreDepartments.length}</span>
                  <span className="sr-only">{t("card.moreDepartments", { count: moreDepartments.length })}</span>
                </>
              )}
            </li>
          )}
          {isStage(idea.stage) && (
            <li className="ms-auto">
              <StageStepper stage={idea.stage} />
            </li>
          )}
        </ul>
      </div>
      {idea.category.cover_file_uuid && <CoverImage uuid={idea.category.cover_file_uuid} className="hidden h-24 w-28 shrink-0 rounded-lg sm:block" />}
    </article>
  )
}
