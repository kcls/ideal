import { describe, expect, it } from "vitest"
import { effectiveSort, feedHref, feedRequest, isFiltered, lastPage, PAGE_SIZE, readFeedState, updateFeed, writeFeedState } from "./feed-state"

const read = (query: string) => readFeedState(new URLSearchParams(query))

describe("feed state", () => {
  it("defaults to the newest ideas, unfiltered, on page 1", () => {
    expect(read("")).toEqual({ q: "", sort: null, stage: null, category: null, following: false, page: 1 })
    expect(feedHref(read(""))).toBe("/")
  })

  it("round-trips through the URL", () => {
    const query = "q=lockers&sort=supported&stage=scoping&category=3&following=1&page=2"
    expect(writeFeedState(read(query)).toString()).toBe(query)
    expect(feedHref(read(query))).toBe(`/?${query}`)
  })

  it("ignores values it doesn't know, and moderators' hidden filter", () => {
    expect(read("sort=heat&stage=approved&category=-1&page=0&following=yes&hidden=1")).toEqual(read(""))
    expect(read("category=2.5&page=1e3")).toEqual(read(""))
  })

  it("sorts by relevance only while searching", () => {
    expect(read("sort=relevance").sort).toBeNull()
    expect(effectiveSort(read(""))).toBe("newest")
    expect(effectiveSort(read("q=lockers"))).toBe("relevance")
    expect(effectiveSort(read("q=lockers&sort=discussed"))).toBe("discussed")
    expect(updateFeed(read("q=lockers&sort=relevance"), { q: "" }).sort).toBeNull()
  })

  it("returns to the first page on any other change", () => {
    const state = read("page=4")
    expect(updateFeed(state, { stage: "launched" }).page).toBe(1)
    expect(updateFeed(state, { page: 5 }).page).toBe(5)
  })

  it("knows when the feed is narrowed", () => {
    expect(isFiltered(read("sort=supported&page=2"))).toBe(false)
    for (const q of ["q=lockers", "stage=launched", "category=3", "following=1"]) expect(isFiltered(read(q))).toBe(true)
  })

  it("asks the API for the page, never for hidden ideas", () => {
    expect(feedRequest(read("page=3&stage=launched&q=x"))).toMatchObject({
      q: "x",
      stages: ["launched"],
      include_hidden: false,
      mine: false,
      limit: PAGE_SIZE,
      offset: 2 * PAGE_SIZE,
    })
  })

  it("counts pages", () => {
    expect(lastPage(0)).toBe(1)
    expect(lastPage(PAGE_SIZE)).toBe(1)
    expect(lastPage(PAGE_SIZE + 1)).toBe(2)
    expect(lastPage(26, 25)).toBe(2)
  })
})
