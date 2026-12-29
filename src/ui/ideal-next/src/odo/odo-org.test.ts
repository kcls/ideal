import { afterEach, describe, expect, it, vi } from "vitest"
import { filterLocationOptions, isWorkingLocation, locationOptions, odoOrg, type OrgUnitNode, type Presence } from "./odo-org"
import { odoAuth } from "./odo-auth"

let nextId = 1
function unit(label: string, presence: Presence, children: OrgUnitNode[] = []): OrgUnitNode {
  const id = nextId++
  const code = label.split(" ")[0].toUpperCase()
  return { id, uuid: `uuid-${label}`, code, label, unit_type: { id: 1, label: presence, presence, operator: "library" }, children }
}

// The shape of odo's demo tree, with siblings out of order as odo-org may return them.
const tree = unit("Odo Library System", "grouping", [
  unit("West Region", "grouping", [unit("Lakeside Branch", "building"), unit("Hilltop Branch", "building")]),
  unit("Support Services", "grouping", [unit("Online Services", "online"), unit("Bookmobile", "mobile")]),
  unit("East Region", "grouping", [unit("Main Street Branch", "building", [unit("Main Street Locker", "device")])]),
])

describe("locationOptions", () => {
  it("lists every unit but the root, in tree order with siblings by label", () => {
    expect(locationOptions(tree).map((o) => "  ".repeat(o.depth) + o.label)).toEqual([
      "East Region",
      "  Main Street Branch",
      "    Main Street Locker",
      "Support Services",
      "  Bookmobile",
      "  Online Services",
      "West Region",
      "  Hilltop Branch",
      "  Lakeside Branch",
    ])
  })

  it("offers only units staff can work at", () => {
    const selectable = locationOptions(tree).filter((o) => o.selectable).map((o) => o.label)
    expect(selectable).toEqual(["Main Street Branch", "Bookmobile", "Online Services", "Hilltop Branch", "Lakeside Branch"])
  })

  it("keys each option by the unit's uuid, and names its parent", () => {
    const [region, branch] = locationOptions(tree)
    expect(region).toMatchObject({ uuid: "uuid-East Region", code: "EAST", parentLabel: null })
    expect(branch).toMatchObject({ uuid: "uuid-Main Street Branch", parentLabel: "East Region" })
  })

  it("is empty for a root with no children", () => {
    expect(locationOptions(unit("Root", "grouping"))).toEqual([])
    expect(locationOptions({ ...unit("Root", "grouping"), children: null })).toEqual([])
  })

  it("leaves the tree it was given unsorted", () => {
    locationOptions(tree)
    expect(tree.children?.map((u) => u.label)).toEqual(["West Region", "Support Services", "East Region"])
  })
})

describe("filterLocationOptions", () => {
  const options = locationOptions(tree)
  const labels = (query: string) => filterLocationOptions(options, query).map((o) => o.label)

  it("keeps everything for a blank query", () => {
    expect(filterLocationOptions(options, "  ")).toBe(options)
  })

  it("keeps a match's place in the tree, and nothing beside it", () => {
    expect(labels("hill")).toEqual(["West Region", "Hilltop Branch"])
  })

  it("keeps what's under a match", () => {
    expect(labels("east")).toEqual(["East Region", "Main Street Branch", "Main Street Locker"])
    expect(labels("main street branch")).toEqual(["East Region", "Main Street Branch", "Main Street Locker"])
  })

  it("matches codes, and ignores case", () => {
    const hq = locationOptions(unit("Root", "grouping", [{ ...unit("Operations Center", "building"), code: "HQ" }]))
    expect(filterLocationOptions(hq, "hq").map((o) => o.label)).toEqual(["Operations Center"])
    expect(labels("LAKESIDE")).toEqual(["West Region", "Lakeside Branch"])
  })

  it("keeps the tree's order across several matches", () => {
    expect(labels("branch")).toEqual(["East Region", "Main Street Branch", "Main Street Locker", "West Region", "Hilltop Branch", "Lakeside Branch"])
  })

  it("is empty when nothing matches", () => {
    expect(labels("zzz")).toEqual([])
  })
})

describe("isWorkingLocation", () => {
  it.each<[Presence, boolean]>([
    ["building", true],
    ["mobile", true],
    ["online", true],
    ["grouping", false],
    ["device", false],
  ])("%s: %s", (presence, expected) => expect(isWorkingLocation(presence)).toBe(expected))
})

describe("odoOrg.tree", () => {
  afterEach(() => vi.restoreAllMocks())

  it("fetches the tree with the session's token", async () => {
    const authFetch = vi.spyOn(odoAuth, "authFetch").mockResolvedValue(new Response(JSON.stringify(tree)))
    expect(await odoOrg.tree()).toEqual(tree)
    expect(authFetch).toHaveBeenCalledWith("/api/v1/odo/org/tree")
  })

  it("throws when odo-org refuses", async () => {
    vi.spyOn(odoAuth, "authFetch").mockResolvedValue(new Response("{}", { status: 503 }))
    await expect(odoOrg.tree()).rejects.toThrow("odo-org answered 503")
  })
})
