import { describe, expect, it } from "vitest"
import type { OrgUnitNode, Presence } from "@/odo/odo-org"
import { filterLocationOptions } from "@/odo/odo-org"
import { impactOptions } from "./impact"

let nextId = 1
function unit(label: string, presence: Presence, children: OrgUnitNode[] = []): OrgUnitNode {
  const id = nextId++
  return { id, uuid: `uuid-${label}`, code: label.split(" ")[0].toUpperCase(), label, unit_type: { id: 1, label: presence, presence, operator: "library" }, children }
}

const tree = unit("Odo Library System", "grouping", [
  unit("West Region", "grouping", [unit("Lakeside Branch", "building", [unit("Lakeside Locker", "device")])]),
  unit("East Region", "grouping"),
])

describe("impactOptions", () => {
  const options = impactOptions(tree, "System-wide")

  it("lists the root as system-wide, then the tree under it", () => {
    expect(options.map((o) => "  ".repeat(o.depth) + o.label)).toEqual([
      "System-wide",
      "  East Region",
      "  West Region",
      "    Lakeside Branch",
      "      Lakeside Locker",
    ])
    expect(options[0].uuid).toBe("uuid-Odo Library System")
  })

  it("lets any unit be chosen, regions and the root too", () => {
    expect(options.every((o) => o.selectable)).toBe(true)
  })

  it("names a unit's parent, but not the root as one", () => {
    expect(options.find((o) => o.label === "West Region")?.parentLabel).toBeNull()
    expect(options.find((o) => o.label === "Lakeside Branch")?.parentLabel).toBe("West Region")
  })

  it("searches as the location picker does", () => {
    expect(filterLocationOptions(options, "lakeside").map((o) => o.label)).toEqual(["System-wide", "West Region", "Lakeside Branch", "Lakeside Locker"])
  })
})
