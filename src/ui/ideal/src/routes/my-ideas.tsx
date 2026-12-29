import { cn } from "cn"
import { useTranslation } from "react-i18next"
import {
  Link,
  redirect,
  useLoaderData,
  type LoaderFunctionArgs,
} from "react-router"

import { api } from "@/api/ideal"
import { IdeaCard } from "@/components/idea-card"
import { Paginator } from "@/components/paginator"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
} from "@/components/ui/empty"
import { loadNamespaces } from "@/i18n"
import { lastPage, PAGE_SIZE } from "@/lib/feed-state"

const TABS = ["submitted", "following"] as const
type Tab = (typeof TABS)[number]

function href(tab: Tab, page = 1): string {
  const params = new URLSearchParams()
  if (tab !== "submitted") params.set("tab", tab)
  if (page > 1) params.set("page", String(page))
  const query = params.toString()
  return query ? `/my-ideas?${query}` : "/my-ideas"
}

export async function loader({ request }: LoaderFunctionArgs) {
  const params = new URL(request.url).searchParams
  const tab: Tab = params.get("tab") === "following" ? "following" : "submitted"
  const pageParam = params.get("page") ?? ""
  const page =
    /^\d+$/.test(pageParam) && Number(pageParam) > 1 ? Number(pageParam) : 1
  const [, result] = await Promise.all([
    loadNamespaces("feed"),
    api.ideas({
      mine: tab === "submitted",
      following: tab === "following",
      sort_by: "updated",
      limit: PAGE_SIZE,
      offset: (page - 1) * PAGE_SIZE,
    }),
  ])
  const pages = lastPage(result.total)
  if (page > pages) throw redirect(href(tab, pages))
  return {
    tab,
    page,
    pages,
    rows: result.rows,
    total: result.total,
    now: new Date().toISOString(),
  }
}

/** The caller's own ideas, and the ones they follow. */
export function Component() {
  const { tab, page, pages, rows, total, now } = useLoaderData<typeof loader>()
  const { t } = useTranslation("feed")
  const loadedAt = new Date(now)
  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-[26px] font-extrabold tracking-tight">
          {t("mine.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("mine.subtitle")}</p>
      </header>
      <nav aria-label={t("mine.tabs")}>
        <ul className="flex gap-1 border-b">
          {TABS.map((key) => (
            <li key={key}>
              <Link
                to={href(key)}
                aria-current={tab === key ? "page" : undefined}
                className={cn(
                  "-mb-px inline-flex border-b-2 px-3 py-2 text-sm font-semibold",
                  tab === key
                    ? "border-primary text-link"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                )}
              >
                {t(`mine.tab.${key}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {t("results.count", { count: total })}
      </p>
      {rows.length === 0 ? (
        <Empty className="rounded-[20px] border border-dashed bg-card">
          <EmptyHeader>
            <EmptyDescription>{t(`mine.empty.${tab}`)}</EmptyDescription>
          </EmptyHeader>
          {tab === "submitted" && (
            <EmptyContent>
              <Button asChild>
                <Link to="/ideas/new">{t("mine.share")}</Link>
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {rows.map((idea) => (
            <li key={idea.id}>
              <IdeaCard idea={idea} now={loadedAt} />
            </li>
          ))}
        </ul>
      )}
      <Paginator page={page} pages={pages} hrefFor={(p) => href(tab, p)} />
    </div>
  )
}
