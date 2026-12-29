import { describe, expect, it } from "vitest"

import type { OrgNode } from "@/api/org"
import {
  choiceFor,
  impactUuid,
  NO_CHOICE,
  placesIn,
  SYSTEM_WIDE,
} from "./impact"

const unit = (uuid: string, children: OrgNode[] = []): OrgNode => ({
  uuid,
  label: uuid,
  children,
})

const root = unit("root", [
  unit("east", [unit("bellevue", [unit("bellevue-teens")]), unit("redmond")]),
  unit("west"),
])

describe("area of impact", () => {
  it("lists an area's places depth first", () => {
    const east = root.children[0]
    expect(placesIn(east).map((p) => [p.node.uuid, p.depth])).toEqual([
      ["bellevue", 0],
      ["bellevue-teens", 1],
      ["redmond", 0],
    ])
    expect(placesIn(root.children[1])).toEqual([])
  })

  it("stands for the root, an area or a place", () => {
    expect(impactUuid(root, NO_CHOICE)).toBeNull()
    expect(impactUuid(root, { area: SYSTEM_WIDE, place: null })).toBe("root")
    expect(impactUuid(root, { area: "east", place: null })).toBe("east")
    expect(impactUuid(root, { area: "east", place: "bellevue-teens" })).toBe(
      "bellevue-teens"
    )
  })

  it("finds the choice for a stored unit", () => {
    expect(choiceFor(root, "root")).toEqual({ area: SYSTEM_WIDE, place: null })
    expect(choiceFor(root, "west")).toEqual({ area: "west", place: null })
    expect(choiceFor(root, "bellevue-teens")).toEqual({
      area: "east",
      place: "bellevue-teens",
    })
    // A unit since removed from the tree: the author picks again.
    expect(choiceFor(root, "gone")).toEqual(NO_CHOICE)
  })
})
