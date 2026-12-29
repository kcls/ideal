import { useTranslation } from "react-i18next"
import { Link, redirect, useLoaderData, useSearchParams, type LoaderFunctionArgs } from "react-router"
import { PlusIcon, SearchIcon, StarIcon, XIcon } from "lucide-react"
import { api, type IdeaSort } from "@/api/ideal"
import { IdeaCard } from "@/components/idea/idea-card"
import { PageHeading } from "@/components/page-heading"
import { Paginator } from "@/components/paginator"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { effectiveSort, feedHref, feedRequest, isFiltered, lastPage, readFeedState, SORTS, updateFeed, writeFeedState, type FeedState } from "@/lib/feed-state"
import { PERMS } from "@/lib/perms"
import { isStage, STAGES } from "@/lib/stages"
import { cn } from "@/lib/utils"
import { usePerm } from "@/odo/permissions"

export async function loader({ request }: LoaderFunctionArgs) {
  const state = readFeedState(new URL(request.url).searchParams)
  const [categories, page] = await Promise.all([api.categories(true), api.ideas(feedRequest(state))])
  // Past the end (the last idea on the last page went): the new last page.
  const pages = lastPage(page.total)
  if (state.page > pages) throw redirect(feedHref({ ...state, page: pages }))
  return {
    state,
    page,
    pages,
    // Retired categories are offered only while their filter is on.
    categories: categories.rows.filter((c) => c.is_active || c.id === state.category),
    // For "5 min. ago": the time the page loaded, so rendering is pure.
    now: new Date().toISOString(),
  }
}

/**
 * The search and filter bar. As the shell's patterns have it, the controls show no
 * labels: the search box has its placeholder, each drop-down its default, and each a
 * label for screen readers. The search box is for phones: from 768 px the top bar's
 * global search runs the same search.
 */
function FilterBar({ state, categories }: { state: FeedState; categories: { id: number; name: string }[] }) {
  const { t } = useTranslation("feed")
  const { t: tc } = useTranslation()
  const [, setParams] = useSearchParams()
  const set = (patch: Partial<FeedState>) => setParams(writeFeedState(updateFeed(state, patch)))
  const sorts = SORTS.filter((s) => s !== "relevance" || state.q)
  const filtered = state.stage !== null || state.category !== null || state.following
  return (
    <div className="flex flex-col gap-3">
      <form
        role="search"
        aria-label={t("search.label")}
        className="relative max-w-md md:hidden"
        onSubmit={(e) => {
          e.preventDefault()
          set({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim() })
        }}
      >
        <label htmlFor="feed-search" className="sr-only">
          {t("search.label")}
        </label>
        <SearchIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
        {/* Keyed by the search, so it shows the URL's after back and forward. */}
        <Input key={state.q} id="feed-search" name="q" type="search" defaultValue={state.q} placeholder={t("search.placeholder")} autoComplete="off" className="bg-card ps-9" />
      </form>
      <div role="group" aria-label={t("filters.label")} className="flex flex-wrap items-center gap-2">
        <label htmlFor="feed-stage" className="sr-only">
          {t("filters.stage")}
        </label>
        <NativeSelect id="feed-stage" value={state.stage ?? ""} onChange={(e) => set({ stage: isStage(e.target.value) ? e.target.value : null })}>
          <NativeSelectOption value="">{t("filters.allStages")}</NativeSelectOption>
          {STAGES.map((stage) => (
            <NativeSelectOption key={stage} value={stage}>
              {tc(`stages.${stage}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <label htmlFor="feed-category" className="sr-only">
          {t("filters.category")}
        </label>
        <NativeSelect id="feed-category" value={state.category ?? ""} onChange={(e) => set({ category: e.target.value ? Number(e.target.value) : null })}>
          <NativeSelectOption value="">{t("filters.allCategories")}</NativeSelectOption>
          {categories.map((c) => (
            <NativeSelectOption key={c.id} value={c.id}>
              {c.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <label htmlFor="feed-sort" className="sr-only">
          {t("sort.label")}
        </label>
        <NativeSelect id="feed-sort" value={effectiveSort(state)} onChange={(e) => set({ sort: e.target.value as IdeaSort })}>
          {sorts.map((sort) => (
            <NativeSelectOption key={sort} value={sort}>
              {t(`sort.${sort}`)}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button
          variant="outline"
          aria-pressed={state.following}
          onClick={() => set({ following: !state.following })}
          className={cn("bg-card", state.following && "border-primary text-brand-text")}
        >
          <StarIcon aria-hidden="true" className={cn(state.following && "fill-current")} />
          {t("filters.following")}
        </Button>
        {filtered && (
          <Button variant="ghost" onClick={() => set({ stage: null, category: null, following: false })}>
            <XIcon aria-hidden="true" />
            {t("filters.clear")}
          </Button>
        )}
      </div>
    </div>
  )
}

/** The ideas everyone has shared: the home page. */
export default function Feed() {
  const { state, page, pages, categories, now } = useLoaderData<typeof loader>()
  const { t } = useTranslation("feed")
  const canWrite = usePerm(PERMS.IDEA_WRITE, "root")
  const loadedAt = new Date(now)
  return (
    <div className="flex flex-col gap-6">
      <PageHeading title={t("title")} description={t("subtitle")}>
        {canWrite && (
          <Button asChild>
            <Link to="/ideas/new">
              <PlusIcon aria-hidden="true" />
              {t("share")}
            </Link>
          </Button>
        )}
      </PageHeading>
      <FilterBar state={state} categories={categories} />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
        <p aria-live="polite">{state.q ? t("results.searching", { count: page.total, q: state.q }) : t("results.count", { count: page.total })}</p>
        {state.q && (
          <Button asChild variant="link" size="sm" className="h-auto p-0">
            <Link to={feedHref(updateFeed(state, { q: "" }))}>{t("filters.clearSearch")}</Link>
          </Button>
        )}
      </div>
      {page.rows.length === 0 ? (
        <Empty className="border border-dashed bg-card">
          <EmptyHeader>
            <EmptyDescription>{isFiltered(state) ? t("empty.filtered") : t("empty.none")}</EmptyDescription>
          </EmptyHeader>
          {!isFiltered(state) && canWrite && (
            <EmptyContent>
              <Button asChild>
                <Link to="/ideas/new">{t("share")}</Link>
              </Button>
            </EmptyContent>
          )}
        </Empty>
      ) : (
        <ul className="flex flex-col gap-3">
          {page.rows.map((idea) => (
            <li key={idea.id}>
              <IdeaCard idea={idea} now={loadedAt} />
            </li>
          ))}
        </ul>
      )}
      <Paginator page={state.page} pages={pages} hrefFor={(p) => feedHref({ ...state, page: p })} />
    </div>
  )
}
