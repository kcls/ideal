import type { IdeaSort, ListIdeasRequest } from "@/api/ideal"
import { isStage, type Stage } from "@/lib/stages"

/**
 * The feed's search, filters, sort and page live in the URL, so a view deep-links and
 * survives reloads and back and forward. Defaults are left out:
 *
 *   /?q=lockers&sort=supported&stage=scoping&category=3&following=1&page=2
 */
export type FeedState = {
  q: string
  /** Null: the API's default, best match while searching, else newest. */
  sort: IdeaSort | null
  stage: Stage | null
  category: number | null
  following: boolean
  /** From 1. */
  page: number
}

/** Ideas per page: cards, so fewer than a table's 25. */
export const PAGE_SIZE = 12

/** The sorts offered, in order; relevance only while searching. */
export const SORTS: readonly IdeaSort[] = ["newest", "supported", "discussed", "updated", "relevance"]

function positiveInt(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value)) return null
  const n = Number(value)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

export function readFeedState(params: URLSearchParams): FeedState {
  const q = params.get("q")?.trim() ?? ""
  const sortParam = params.get("sort") as IdeaSort | null
  const sort = sortParam && SORTS.includes(sortParam) && (sortParam !== "relevance" || q) ? sortParam : null
  const stage = params.get("stage")
  return {
    q,
    sort,
    stage: isStage(stage) ? stage : null,
    category: positiveInt(params.get("category")),
    following: params.get("following") === "1",
    page: positiveInt(params.get("page")) ?? 1,
  }
}

export function writeFeedState(state: FeedState): URLSearchParams {
  const out = new URLSearchParams()
  if (state.q) out.set("q", state.q)
  if (state.sort) out.set("sort", state.sort)
  if (state.stage) out.set("stage", state.stage)
  if (state.category) out.set("category", String(state.category))
  if (state.following) out.set("following", "1")
  if (state.page > 1) out.set("page", String(state.page))
  return out
}

/** The feed's address for a state. */
export function feedHref(state: FeedState): string {
  const query = writeFeedState(state).toString()
  return query ? `/?${query}` : "/"
}

/** The sort the API will apply, for showing which one is chosen. */
export function effectiveSort(state: FeedState): IdeaSort {
  return state.sort ?? (state.q ? "relevance" : "newest")
}

/** Any change but the page's returns to the first page. */
export function updateFeed(state: FeedState, patch: Partial<FeedState>): FeedState {
  const next = { ...state, ...patch }
  if (patch.page === undefined) next.page = 1
  // Clearing the search leaves no relevance to sort by.
  if (!next.q && next.sort === "relevance") next.sort = null
  return next
}

/** Whether anything narrows the feed (the search, or a filter). */
export function isFiltered(state: FeedState): boolean {
  return state.q !== "" || state.stage !== null || state.category !== null || state.following
}

export function feedRequest(state: FeedState): ListIdeasRequest {
  return {
    q: state.q || null,
    sort_by: state.sort,
    stages: state.stage ? [state.stage] : [],
    category_id: state.category,
    following: state.following,
    include_hidden: false,
    mine: false,
    limit: PAGE_SIZE,
    offset: (state.page - 1) * PAGE_SIZE,
  }
}

/** The last page holding any of `total` items (1 when there are none). */
export function lastPage(total: number, pageSize = PAGE_SIZE): number {
  return Math.max(1, Math.ceil(total / pageSize))
}
