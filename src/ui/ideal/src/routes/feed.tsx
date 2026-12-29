import { cn } from "cn"
import { EyeOffIcon, StarIcon, XIcon } from "lucide-react"
import { useTranslation } from "react-i18next"
import {
  Link,
  redirect,
  useLoaderData,
  useSearchParams,
  type LoaderFunctionArgs,
} from "react-router"

import { api, type IdeaSort } from "@/api/ideal"
import { me, useCan } from "@/auth/me"
import { PERMS } from "@/auth/perms"
import { IdeaCard } from "@/components/idea-card"
import { Paginator } from "@/components/paginator"
import { Button } from "@/components/ui/button"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { loadNamespaces } from "@/i18n"
import {
  effectiveSort,
  feedRequest,
  lastPage,
  readFeedState,
  SORTS,
  updateFeed,
  writeFeedState,
  type FeedState,
} from "@/lib/feed-state"
import { isStage, STAGES } from "@/lib/stages"

/** Radix Select can't hold an empty value, so "any" is a word. */
const ANY = "any"

function href(state: FeedState): string {
  const query = writeFeedState(state).toString()
  return query ? `/?${query}` : "/"
}

export async function loader({ request }: LoaderFunctionArgs) {
  const state = readFeedState(new URL(request.url).searchParams)
  const [, , categories, page] = await Promise.all([
    loadNamespaces("feed"),
    me.load(),
    api.categories(true),
    api.ideas(feedRequest(state, me.can(PERMS.MODERATE))),
  ])
  // Past the end (the last idea on the last page went): the new last page.
  const pages = lastPage(page.total)
  if (state.page > pages) throw redirect(href({ ...state, page: pages }))
  return {
    state,
    page,
    pages,
    // Retired categories are offered only while their filter is on.
    categories: categories.rows.filter(
      (c) => c.is_active || c.id === state.category
    ),
    // For "5 min. ago": the time the page loaded, so rendering is pure.
    now: new Date().toISOString(),
  }
}

function SortTabs({ state }: { state: FeedState }) {
  const { t } = useTranslation("feed")
  const [, setParams] = useSearchParams()
  const sorts = SORTS.filter((s) => s !== "relevance" || state.q)
  return (
    <ToggleGroup
      type="single"
      aria-label={t("sort.label")}
      value={effectiveSort(state)}
      onValueChange={(value) => {
        // Choosing the current tab again would clear the group's value.
        if (value)
          setParams(
            writeFeedState(updateFeed(state, { sort: value as IdeaSort }))
          )
      }}
      className="flex-wrap gap-1"
    >
      {sorts.map((sort) => (
        <ToggleGroupItem
          key={sort}
          value={sort}
          className="rounded-full px-3.5 text-[13px] font-bold data-[state=on]:bg-foreground data-[state=on]:text-background"
        >
          {t(`sort.${sort}`)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}

function Filters({
  state,
  categories,
}: {
  state: FeedState
  categories: { id: number; name: string }[]
}) {
  const { t } = useTranslation("feed")
  const { t: tc } = useTranslation()
  const [, setParams] = useSearchParams()
  const canModerate = useCan(PERMS.MODERATE)
  const set = (patch: Partial<FeedState>) =>
    setParams(writeFeedState(updateFeed(state, patch)))
  const filtered =
    state.stage !== null ||
    state.category !== null ||
    state.following ||
    state.hidden
  return (
    <div
      role="group"
      aria-label={t("filters.label")}
      className="flex flex-wrap items-center gap-2"
    >
      <Select
        value={state.stage ?? ANY}
        onValueChange={(v) => set({ stage: isStage(v) ? v : null })}
      >
        <SelectTrigger
          aria-label={t("filters.stage")}
          className="rounded-full bg-card data-[filtered=true]:border-primary data-[filtered=true]:text-link"
          data-filtered={state.stage !== null}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>{t("filters.allStages")}</SelectItem>
          {STAGES.map((stage) => (
            <SelectItem key={stage} value={stage}>
              {tc(`stages.${stage}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={state.category === null ? ANY : String(state.category)}
        onValueChange={(v) => set({ category: v === ANY ? null : Number(v) })}
      >
        <SelectTrigger
          aria-label={t("filters.category")}
          className="rounded-full bg-card data-[filtered=true]:border-primary data-[filtered=true]:text-link"
          data-filtered={state.category !== null}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>{t("filters.allCategories")}</SelectItem>
          {categories.map((c) => (
            <SelectItem key={c.id} value={String(c.id)}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Toggle
        variant="outline"
        pressed={state.following}
        onPressedChange={(following) => set({ following })}
        className="rounded-full bg-card data-[state=on]:border-primary data-[state=on]:text-link"
      >
        <StarIcon className={cn(state.following && "fill-current")} />
        {t("filters.following")}
      </Toggle>
      {canModerate && (
        <Toggle
          variant="outline"
          pressed={state.hidden}
          onPressedChange={(hidden) => set({ hidden })}
          className="rounded-full bg-card data-[state=on]:border-primary data-[state=on]:text-link"
        >
          <EyeOffIcon />
          {t("filters.hidden")}
        </Toggle>
      )}
      {filtered && (
        <Button
          variant="ghost"
          className="rounded-full"
          onClick={() =>
            set({
              stage: null,
              category: null,
              following: false,
              hidden: false,
            })
          }
        >
          <XIcon data-icon="inline-start" />
          {t("filters.clear")}
        </Button>
      )}
    </div>
  )
}

/** The idea feed: the prototype's home page. */
export function Component() {
  const { state, page, pages, categories, now } = useLoaderData<typeof loader>()
  const { t } = useTranslation("feed")
  const loadedAt = new Date(now)
  const filtered =
    state.q !== "" ||
    state.stage !== null ||
    state.category !== null ||
    state.following
  return (
    <div className="mx-auto flex max-w-[860px] flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-[26px] font-extrabold tracking-tight">
          {t("title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
      </header>
      <div className="flex flex-col gap-3">
        <SortTabs state={state} />
        <Filters state={state} categories={categories} />
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <p aria-live="polite">
          {state.q
            ? t("results.searching", { count: page.total, q: state.q })
            : t("results.count", { count: page.total })}
        </p>
        {state.q && (
          <Button asChild variant="link" size="sm" className="h-auto p-0">
            <Link to={href(updateFeed(state, { q: "" }))}>
              {t("filters.clearSearch")}
            </Link>
          </Button>
        )}
      </div>
      {page.rows.length === 0 ? (
        <Empty className="rounded-[20px] border border-dashed bg-card">
          <EmptyHeader>
            <EmptyDescription>
              {filtered ? t("empty.filtered") : t("empty.none")}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="flex flex-col gap-3.5">
          {page.rows.map((idea) => (
            <li key={idea.id}>
              <IdeaCard idea={idea} now={loadedAt} />
            </li>
          ))}
        </ul>
      )}
      <Paginator
        page={state.page}
        pages={pages}
        hrefFor={(p) => href({ ...state, page: p })}
      />
    </div>
  )
}
