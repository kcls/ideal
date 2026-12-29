import type { Comment } from "@/api/ideal"

/** A top-level comment and its replies; threads are one level deep. */
export type Thread = { comment: Comment; replies: Comment[] }

/**
 * The comments as threads, in the API's order (oldest first). A reply
 * whose parent isn't in the list (it can't be, but the API is the
 * authority) still shows, as its own thread.
 */
export function threads(comments: readonly Comment[]): Thread[] {
  const byRoot = new Map<number, Thread>()
  const out: Thread[] = []
  for (const c of comments) {
    if (c.parent_id == null) {
      const thread = { comment: c, replies: [] }
      byRoot.set(c.id, thread)
      out.push(thread)
    }
  }
  for (const c of comments) {
    if (c.parent_id == null) continue
    const parent = byRoot.get(c.parent_id)
    if (parent) parent.replies.push(c)
    else out.push({ comment: c, replies: [] })
  }
  return out
}

/** Comments people can read: neither deleted nor hidden from them. */
export function visibleCount(comments: readonly Comment[]): number {
  return comments.filter((c) => !c.deleted && c.body != null).length
}

/** The API's limit on a comment, in characters. */
export const COMMENT_MAX = 4000
