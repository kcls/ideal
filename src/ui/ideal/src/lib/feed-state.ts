import type { IdeaSort, ListIdeasRequest } from "@/api/ideal"
import { isStage, type Stage } from "@/lib/stages"

/**
 * The feed's search, filters, sort and page live in the URL, so a view
 * deep-links and survives reloads and back/forward. Defaults are left out:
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
  /** Moderators only: include hidden ideas. */
  hidden: boolean
  /** From 1. */
  page: number
}

export const PAGE_SIZE = 12

/** The sorts offered, in the tabs' order; relevance only while searching. */
export const SORTS: readonly IdeaSort[] = [
  "newest",
  "supported",
  "discussed",
  "updated",
  "relevance",
]

function positiveInt(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value)) return null
  const n = Number(value)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

export function readFeedState(params: URLSearchParams): FeedState {
  const q = params.get("q")?.trim() ?? ""
  const sortParam = params.get("sort") as IdeaSort | null
  const sort =
    sortParam && SORTS.includes(sortParam) && (sortParam !== "relevance" || q)
      ? sortParam
      : null
  const stage = params.get("stage")
  return {
    q,
    sort,
    stage: isStage(stage) ? stage : null,
    category: positiveInt(params.get("category")),
    following: params.get("following") === "1",
    hidden: params.get("hidden") === "1",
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
  if (state.hidden) out.set("hidden", "1")
  if (state.page > 1) out.set("page", String(state.page))
  return out
}

/** The sort the API will apply, for showing which tab is current. */
export function effectiveSort(state: FeedState): IdeaSort {
  return state.sort ?? (state.q ? "relevance" : "newest")
}

/** Any change but the page's returns to the first page. */
export function updateFeed(
  state: FeedState,
  patch: Partial<FeedState>
): FeedState {
  const next = { ...state, ...patch }
  if (patch.page === undefined) next.page = 1
  // Clearing the search leaves no relevance to sort by.
  if (!next.q && next.sort === "relevance") next.sort = null
  return next
}

export function feedRequest(
  state: FeedState,
  canModerate: boolean
): ListIdeasRequest {
  return {
    q: state.q || null,
    sort_by: state.sort,
    stages: state.stage ? [state.stage] : [],
    category_id: state.category,
    following: state.following,
    include_hidden: canModerate && state.hidden,
    mine: false,
    limit: PAGE_SIZE,
    offset: (state.page - 1) * PAGE_SIZE,
  }
}

/** The last page holding any of `total` ideas (1 when there are none). */
export function lastPage(total: number): number {
  return Math.max(1, Math.ceil(total / PAGE_SIZE))
}
