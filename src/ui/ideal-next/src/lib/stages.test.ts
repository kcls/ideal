import { describe, expect, it } from "vitest"

import common from "@/locales/en/common.json"
import { isStage, MAIN_PATH, STAGES, stepOf, toneOf } from "./stages"

describe("stages", () => {
  it("has a label for every stage", () => {
    for (const stage of STAGES) expect(common.stages[stage]).toBeTruthy()
  })

  it("steps along the main path, revisions at the panel", () => {
    expect(MAIN_PATH.map(stepOf)).toEqual([1, 2, 3, 4, 5, 6])
    expect(stepOf("revisions_requested")).toBe(3)
    expect(stepOf("closed_referred_out")).toBeNull()
  })

  it("colours closed stages as stopped", () => {
    expect(toneOf("closed_criteria")).toBe("stop")
    expect(toneOf("launched")).toBe("done")
  })

  it("knows a stage from anything else", () => {
    expect(isStage("panel_review")).toBe(true)
    expect(isStage("approved")).toBe(false)
    expect(isStage(null)).toBe(false)
  })
})
