import { cn } from "cn"
import {
  Building2Icon,
  EyeOffIcon,
  MessageSquareIcon,
  ThumbsUpIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router"

import type { IdeaSummary } from "@/api/ideal"
import { CoverImage } from "@/components/cover-image"
import { StageStepper } from "@/components/stage-stepper"
import { Badge } from "@/components/ui/badge"
import { useFormat } from "@/hooks/use-format"
import { isStage } from "@/lib/stages"

const chip =
  "inline-flex items-center gap-1.5 rounded-full bg-background px-2.5 py-1 [&_svg]:size-3.5"

/**
 * An idea in the feed, as the prototype's warm card: category, author and
 * age; the title and summary; comments, supporters, the reviewing
 * department and the stage; the category's cover. The title's link
 * stretches over the card, so the whole card opens the idea while staying
 * one link for keyboards and screen readers.
 */
export function IdeaCard({ idea, now }: { idea: IdeaSummary; now: Date }) {
  const { t } = useTranslation("feed")
  const format = useFormat()
  const [department, ...moreDepartments] = idea.departments
  const titleId = `idea-${idea.id}-title`
  return (
    <article
      aria-labelledby={titleId}
      className="relative flex gap-4 rounded-[20px] border bg-card p-4 shadow-card transition-shadow focus-within:ring-2 focus-within:ring-ring hover:shadow-md sm:p-5"
    >
      <div className="min-w-0 flex-1">
        <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <Badge variant="accent" className="font-bold">
            {idea.category.name}
          </Badge>
          {idea.hidden && (
            <Badge variant="destructive">
              <EyeOffIcon data-icon="inline-start" />
              {t("card.hidden")}
            </Badge>
          )}
          <span>{idea.author.display_name ?? t("card.unknownAuthor")}</span>
          <span aria-hidden="true">·</span>
          <time
            dateTime={idea.created_at}
            title={format.dateTime(idea.created_at)}
          >
            {format.ago(idea.created_at, now)}
          </time>
        </div>
        <h2
          id={titleId}
          className="text-[17px] leading-snug font-extrabold tracking-tight"
        >
          <Link
            to={`/ideas/${idea.id}`}
            className="outline-none after:absolute after:inset-0 after:rounded-[20px]"
          >
            {idea.title}
          </Link>
        </h2>
        <p className="mt-1 line-clamp-2 text-[13px] text-body">
          {idea.summary}
        </p>
        <ul className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-semibold text-muted-foreground">
          <li className={chip}>
            <MessageSquareIcon aria-hidden="true" />
            {t("card.comments", { count: idea.comment_count })}
          </li>
          <li className={cn(chip, idea.supported && "text-link")}>
            <ThumbsUpIcon
              aria-hidden="true"
              className={cn(idea.supported && "fill-current")}
            />
            {t("card.supporters", { count: idea.support_count })}
            {idea.supported && (
              <span className="sr-only">, {t("card.supported")}</span>
            )}
          </li>
          {department && (
            <li className={chip}>
              <Building2Icon aria-hidden="true" />
              <span className="sr-only">{t("card.departments")}: </span>
              {department.name}
              {moreDepartments.length > 0 && (
                <>
                  <span aria-hidden="true">+{moreDepartments.length}</span>
                  <span className="sr-only">
                    {t("card.moreDepartments", {
                      count: moreDepartments.length,
                    })}
                  </span>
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
      {idea.category.cover_file_uuid && (
        <CoverImage
          uuid={idea.category.cover_file_uuid}
          className="hidden h-24 w-[118px] shrink-0 rounded-[14px] sm:block"
        />
      )}
    </article>
  )
}
