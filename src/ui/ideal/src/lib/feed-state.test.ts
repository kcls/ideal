import { describe, expect, it } from "vitest"

import {
  effectiveSort,
  feedRequest,
  lastPage,
  PAGE_SIZE,
  readFeedState,
  updateFeed,
  writeFeedState,
} from "./feed-state"

const read = (query: string) => readFeedState(new URLSearchParams(query))

describe("feed state", () => {
  it("defaults to the newest ideas, unfiltered, on page 1", () => {
    expect(read("")).toEqual({
      q: "",
      sort: null,
      stage: null,
      category: null,
      following: false,
      hidden: false,
      page: 1,
    })
    expect(writeFeedState(read("")).toString()).toBe("")
  })

  it("round-trips through the URL", () => {
    const query =
      "q=lockers&sort=supported&stage=scoping&category=3&following=1&hidden=1&page=2"
    expect(writeFeedState(read(query)).toString()).toBe(query)
  })

  it("ignores values it doesn't know", () => {
    expect(
      read("sort=heat&stage=approved&category=-1&page=0&following=yes")
    ).toEqual(read(""))
    expect(read("category=2.5&page=1e3")).toEqual(read(""))
  })

  it("sorts by relevance only while searching", () => {
    expect(read("sort=relevance").sort).toBeNull()
    expect(effectiveSort(read(""))).toBe("newest")
    expect(effectiveSort(read("q=lockers"))).toBe("relevance")
    expect(effectiveSort(read("q=lockers&sort=discussed"))).toBe("discussed")
    const cleared = updateFeed(read("q=lockers&sort=relevance"), { q: "" })
    expect(cleared.sort).toBeNull()
  })

  it("returns to the first page on any other change", () => {
    const state = read("page=4")
    expect(updateFeed(state, { stage: "launched" }).page).toBe(1)
    expect(updateFeed(state, { page: 5 }).page).toBe(5)
  })

  it("asks for hidden ideas only for moderators", () => {
    const state = read("hidden=1&page=3&stage=launched")
    expect(feedRequest(state, false).include_hidden).toBe(false)
    expect(feedRequest(state, true)).toMatchObject({
      include_hidden: true,
      stages: ["launched"],
      limit: PAGE_SIZE,
      offset: 2 * PAGE_SIZE,
    })
  })

  it("counts pages", () => {
    expect(lastPage(0)).toBe(1)
    expect(lastPage(PAGE_SIZE)).toBe(1)
    expect(lastPage(PAGE_SIZE + 1)).toBe(2)
  })
})
