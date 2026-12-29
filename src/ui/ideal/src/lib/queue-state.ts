import type { DueFilter, QueueSort, ReviewQueueRequest } from "@/api/ideal"

/**
 * The review queue's tab, filters, sort and page, kept in the URL as the
 * feed's are (feed-state.ts). Defaults are left out:
 *
 *   /review?tab=all&department=4&due=overdue&sort=waiting&page=2
 */
export type QueueTab = "mine" | "intake" | "all" | "panel"

/** Directors' tabs; reviewers have "mine" only (the API's rule). */
export const DIRECTOR_TABS: readonly QueueTab[] = ["intake", "all", "panel"]
export const TABS: readonly QueueTab[] = ["mine", ...DIRECTOR_TABS]
export const SORTS: readonly QueueSort[] = ["due", "waiting", "newest"]
export const DUES: readonly DueFilter[] = ["overdue", "due_soon"]

export type QueueState = {
  tab: QueueTab
  department: number | null
  due: DueFilter | null
  /** Null: the API's default, soonest due first. */
  sort: QueueSort | null
  /** From 1. */
  page: number
}

export const PAGE_SIZE = 25

function positiveInt(value: string | null): number | null {
  if (value === null || !/^\d+$/.test(value)) return null
  const n = Number(value)
  return Number.isSafeInteger(n) && n > 0 ? n : null
}

function oneOf<T extends string>(
  list: readonly T[],
  value: string | null
): T | null {
  return list.includes(value as T) ? (value as T) : null
}

/** A reviewer who asks for a director's tab gets their own. */
export function readQueueState(
  params: URLSearchParams,
  isDirector: boolean
): QueueState {
  const tab = oneOf(TABS, params.get("tab")) ?? "mine"
  return {
    tab: isDirector || tab === "mine" ? tab : "mine",
    department: positiveInt(params.get("department")),
    due: oneOf(DUES, params.get("due")),
    sort: oneOf(SORTS, params.get("sort")),
    page: positiveInt(params.get("page")) ?? 1,
  }
}

export function writeQueueState(state: QueueState): URLSearchParams {
  const out = new URLSearchParams()
  if (state.tab !== "mine") out.set("tab", state.tab)
  if (state.department) out.set("department", String(state.department))
  if (state.due) out.set("due", state.due)
  if (state.sort) out.set("sort", state.sort)
  if (state.page > 1) out.set("page", String(state.page))
  return out
}

/**
 * Any change but the page's returns to the first page; a new tab also
 * drops the department, whose list differs by tab.
 */
export function updateQueue(
  state: QueueState,
  patch: Partial<QueueState>
): QueueState {
  const next = { ...state, ...patch }
  if (patch.page === undefined) next.page = 1
  if (
    patch.tab !== undefined &&
    patch.tab !== state.tab &&
    patch.department === undefined
  )
    next.department = null
  return next
}

export function queueRequest(state: QueueState): ReviewQueueRequest {
  const panel = state.tab === "panel"
  return {
    scope: state.tab === "panel" ? "all" : state.tab,
    stages: panel ? ["panel_review"] : [],
    department_id: state.department,
    due: state.due,
    sort_by: state.sort,
    limit: PAGE_SIZE,
    offset: (state.page - 1) * PAGE_SIZE,
  }
}

export function queueHref(state: QueueState): string {
  const query = writeQueueState(state).toString()
  return query ? `/review?${query}` : "/review"
}
