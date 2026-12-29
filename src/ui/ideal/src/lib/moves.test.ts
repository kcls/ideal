import { describe, expect, it } from "vitest"

import type { Move, ReviewDetail } from "@/api/ideal"
import { blockersOf, inputsOf, moveKey, ordered } from "./moves"

const move = (to_stage: string, needs: Move["needs"] = []): Move => ({
  to_stage,
  who: "director",
  needs,
})

const review = (extra: Partial<ReviewDetail>) =>
  ({ routings: [], feasibility: null, ...extra }) as ReviewDetail

describe("moves", () => {
  it("asks for reasons and pathways, and waits on routing and summaries", () => {
    const close = move("closed_criteria", ["public_reason"])
    expect(inputsOf(close)).toEqual(["public_reason"])
    expect(blockersOf(close, review({}))).toEqual([])

    const assign = move("feasibility_review", ["department"])
    expect(inputsOf(assign)).toEqual([])
    expect(blockersOf(assign, review({}))).toEqual(["department"])
    const routed = review({ routings: [{}] as ReviewDetail["routings"] })
    expect(blockersOf(assign, routed)).toEqual([])

    const toPanel = move("panel_review", ["feasibility_summary"])
    expect(blockersOf(toPanel, review({}))).toEqual(["feasibility_summary"])
  })

  it("names each move by where it goes from where", () => {
    expect(moveKey("submitted", "feasibility_review")).toBe("assign")
    expect(moveKey("revisions_requested", "feasibility_review")).toBe(
      "backToFeasibility"
    )
    expect(moveKey("panel_review", "submitted")).toBe("returnToIntake")
    expect(moveKey("closed_not_feasible", "submitted")).toBe("reopen")
    expect(moveKey("launched", "submitted")).toBe("reopen")
    expect(moveKey("scoping", "closed_referred_out")).toBe("closeReferredOut")
  })

  it("puts setbacks after forward moves", () => {
    const moves = [
      move("submitted"),
      move("closed_criteria"),
      move("panel_review"),
    ]
    expect(ordered(moves).map((m) => m.to_stage)).toEqual([
      "panel_review",
      "submitted",
      "closed_criteria",
    ])
  })
})
