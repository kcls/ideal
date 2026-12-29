import { cn } from "cn"
import {
  ArrowLeftIcon,
  ExternalLinkIcon,
  LockIcon,
  StarIcon,
} from "lucide-react"
import { useTranslation } from "react-i18next"
import {
  Link,
  NavLink,
  Outlet,
  useLoaderData,
  useRevalidator,
  useRouteLoaderData,
  type LoaderFunctionArgs,
} from "react-router"

import { api, type ReviewDetail } from "@/api/ideal"
import { DueBadge, PriorityLabel } from "@/components/review/badges"
import { useFormat } from "@/hooks/use-format"
import { loadNamespaces } from "@/i18n"
import { orRefused, requireIdParam } from "@/lib/loader"
import { isStage, TONE_CLASSES, toneOf } from "@/lib/stages"

/**
 * An idea's review workspace: the review (`review/get`) for the header
 * and every tab below, which read it with useReview(). Only its routed
 * departments' members and directors may open it; anyone else gets this
 * page's "no access".
 */
export async function loader({ params }: LoaderFunctionArgs) {
  const id = requireIdParam(params.id)
  const [, review] = await Promise.all([
    loadNamespaces("review", "idea"),
    orRefused(api.review(id)),
  ])
  return { review }
}

/** For the workspace's tabs: the review, and a way to reload it. */
export function useReview() {
  const data = useRouteLoaderData<typeof loader>("review")
  if (!data) throw new Error("useReview outside the review workspace")
  const revalidator = useRevalidator()
  return {
    review: data.review as ReviewDetail,
    reload: () => void revalidator.revalidate(),
  }
}

const TABS = [
  { path: "", key: "overview" },
  { path: "feasibility", key: "feasibility" },
  { path: "scoping", key: "scoping" },
  { path: "discussion", key: "discussion" },
  { path: "history", key: "history" },
] as const

function Meta({ review }: { review: ReviewDetail }) {
  const { t } = useTranslation("review")
  const { t: tc } = useTranslation()
  const format = useFormat()
  const idea = review.idea
  const tone = isStage(idea.stage) ? TONE_CLASSES[toneOf(idea.stage)] : null
  return (
    <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      <div className="flex gap-1.5">
        <dt className="text-muted-foreground">{t("meta.stage")}</dt>
        <dd className={cn("font-bold", tone?.text)}>
          {isStage(idea.stage) ? tc(`stages.${idea.stage}`) : idea.stage}
        </dd>
      </div>
      <div className="flex gap-1.5">
        <dt className="text-muted-foreground">{t("meta.departments")}</dt>
        <dd>
          {review.routings.length === 0
            ? t("notRouted")
            : review.routings.map((r, i) => (
                <span key={r.department.id}>
                  {i > 0 && ", "}
                  {r.department.name}
                  {r.department.is_primary && (
                    <>
                      <StarIcon
                        aria-hidden="true"
                        className="ms-0.5 inline size-3 fill-current align-baseline text-warning"
                      />
                      <span className="sr-only"> ({t("meta.primary")})</span>
                    </>
                  )}
                </span>
              ))}
        </dd>
      </div>
      <div className="flex gap-1.5">
        <dt className="text-muted-foreground">{t("meta.manager")}</dt>
        <dd>
          {idea.responsible_manager?.display_name ??
            (idea.responsible_manager ? t("unknownPerson") : t("meta.none"))}
        </dd>
      </div>
      {/* The date stays after the review; it only matters during one. */}
      {review.feasibility_due_on && idea.stage === "feasibility_review" && (
        <div className="flex items-center gap-1.5">
          <dt className="text-muted-foreground">{t("meta.due")}</dt>
          <dd className="flex items-center gap-1.5">
            {format.day(review.feasibility_due_on)}
            {review.due_status && <DueBadge status={review.due_status} />}
          </dd>
        </div>
      )}
      <div className="flex gap-1.5">
        <dt className="text-muted-foreground">{t("meta.priority")}</dt>
        <dd>
          <PriorityLabel priority={review.priority} />
        </dd>
      </div>
    </dl>
  )
}

export function Component() {
  const { review } = useLoaderData<typeof loader>()
  const { t } = useTranslation("review")
  const idea = review.idea
  return (
    <div className="flex flex-col gap-5">
      <Link
        to="/review"
        className="inline-flex items-center gap-1.5 self-start text-sm text-muted-foreground hover:text-foreground hover:underline"
      >
        <ArrowLeftIcon aria-hidden="true" className="size-4 rtl:rotate-180" />
        {t("queue.title")}
      </Link>
      <header className="flex flex-col gap-3 rounded-[20px] border bg-card p-5 shadow-card">
        <p className="inline-flex items-center gap-1.5 text-xs font-bold text-warning">
          <LockIcon aria-hidden="true" className="size-3.5" />
          {t("private")}
        </p>
        <h1 className="text-[24px] leading-tight font-extrabold tracking-tight [overflow-wrap:anywhere]">
          {idea.title}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("byline", {
            name: idea.author.display_name ?? t("unknownPerson"),
          })}{" "}
          ·{" "}
          <Link
            to={`/ideas/${idea.id}`}
            className="inline-flex items-center gap-1 text-link underline-offset-4 hover:underline"
          >
            {t("publicPage")}
            <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
          </Link>
        </p>
        <Meta review={review} />
      </header>
      <nav aria-label={t("tabs.label")} className="overflow-x-auto">
        <ul className="flex gap-1 border-b">
          {TABS.map((tab) => (
            <li key={tab.key}>
              <NavLink
                to={tab.path}
                end={tab.path === ""}
                className={({ isActive }) =>
                  cn(
                    "-mb-px inline-flex border-b-2 px-3 py-2 text-sm font-semibold whitespace-nowrap",
                    isActive
                      ? "border-primary text-link"
                      : "border-transparent text-muted-foreground hover:text-foreground"
                  )
                }
              >
                {t(`tabs.${tab.key}`)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
      <Outlet />
    </div>
  )
}
