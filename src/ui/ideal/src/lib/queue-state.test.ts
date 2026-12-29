import { describe, expect, it } from "vitest"

import {
  PAGE_SIZE,
  queueHref,
  queueRequest,
  readQueueState,
  updateQueue,
  writeQueueState,
} from "./queue-state"

const read = (query: string, director = true) =>
  readQueueState(new URLSearchParams(query), director)

describe("queue state", () => {
  it("defaults to the caller's departments, soonest due first", () => {
    expect(read("")).toEqual({
      tab: "mine",
      department: null,
      due: null,
      sort: null,
      page: 1,
    })
    expect(queueHref(read(""))).toBe("/review")
  })

  it("round-trips through the URL", () => {
    const query = "tab=all&department=4&due=overdue&sort=waiting&page=2"
    expect(writeQueueState(read(query)).toString()).toBe(query)
  })

  it("keeps reviewers to their own tab", () => {
    expect(read("tab=intake", false).tab).toBe("mine")
    expect(read("tab=intake", true).tab).toBe("intake")
  })

  it("ignores values it doesn't know", () => {
    expect(
      read("tab=everything&due=late&sort=best&department=x&page=-2")
    ).toEqual(read(""))
  })

  it("starts a new tab afresh", () => {
    const state = read("tab=all&department=4&page=3")
    expect(updateQueue(state, { tab: "intake" })).toMatchObject({
      tab: "intake",
      department: null,
      page: 1,
    })
    expect(updateQueue(state, { page: 4 }).department).toBe(4)
  })

  it("asks the API for the panel's queue as all ideas in panel review", () => {
    expect(queueRequest(read("tab=panel&page=2"))).toMatchObject({
      scope: "all",
      stages: ["panel_review"],
      limit: PAGE_SIZE,
      offset: PAGE_SIZE,
    })
    expect(queueRequest(read("tab=intake")).scope).toBe("intake")
  })
})
