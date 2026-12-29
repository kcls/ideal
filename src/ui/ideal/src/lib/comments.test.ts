import { describe, expect, it } from "vitest"

import type { Comment } from "@/api/ideal"
import { threads, visibleCount } from "./comments"

const comment = (
  id: number,
  parent: number | null,
  extra: Partial<Comment> = {}
): Comment => ({
  id,
  parent_id: parent,
  body: `comment ${id}`,
  author: {
    uuid: "e2e00000-0000-4000-a000-000000000405",
    display_name: "Staff",
  },
  created_at: "2026-11-30T12:00:00Z",
  edited_at: null,
  deleted: false,
  hidden: false,
  can_edit: false,
  moderation: null,
  ...extra,
})

describe("threads", () => {
  it("groups replies under their comment, in order", () => {
    const got = threads([
      comment(1, null),
      comment(2, 1),
      comment(3, null),
      comment(4, 1),
    ])
    expect(got.map((t) => [t.comment.id, t.replies.map((r) => r.id)])).toEqual([
      [1, [2, 4]],
      [3, []],
    ])
  })

  it("keeps a reply whose parent is missing", () => {
    expect(threads([comment(5, 99)]).map((t) => t.comment.id)).toEqual([5])
  })

  it("counts what people can read", () => {
    const rows = [
      comment(1, null),
      comment(2, null, { deleted: true, body: null }),
      comment(3, null, { hidden: true, body: null }),
    ]
    expect(visibleCount(rows)).toBe(1)
  })
})
