import type { components } from "@/odo/api/odo-org"
import { odoAuth } from "@/odo/odo-auth"

/**
 * A small client for odo-org, typed from odo's published spec (src/odo/api,
 * scripts/generate-odo-types.sh), and the rule for which org units are working
 * locations.
 */

type Schemas = components["schemas"]
export type OrgUnitNode = Schemas["OrgUnitResponse"]
export type Presence = Schemas["Presence"]

const BASE = "/api/v1/odo/org"

/** An org unit as one choice in a location picker. */
export interface LocationOption {
  /** What gets saved: odo's stable id for the unit, never its integer id. */
  uuid: string
  label: string
  /** The unit's short code, such as MAIN; matched by search but not shown. */
  code: string
  /** The label of the unit it sits under; null for the root's children. */
  parentLabel: string | null
  /** 0 for the root's children (regions and divisions), 1 for theirs, and so on. */
  depth: number
  /** False for units listed only to keep the tree's shape. */
  selectable: boolean
}

/**
 * Whether staff can work at a unit whose type has this presence. Groupings
 * (regions, divisions) are only places in the tree, and devices (lockers, book
 * drops) are unattended. odo decides by presence, never by a type's label.
 */
export function isWorkingLocation(presence: Presence): boolean {
  return presence !== "grouping" && presence !== "device"
}

/** Every unit below the root, in tree order, siblings sorted by label as in odo-admin. */
export function locationOptions(root: OrgUnitNode): LocationOption[] {
  const options: LocationOption[] = []
  const visit = (units: readonly OrgUnitNode[], parentLabel: string | null, depth: number) => {
    for (const unit of [...units].sort((a, b) => a.label.localeCompare(b.label))) {
      const selectable = isWorkingLocation(unit.unit_type.presence)
      options.push({ uuid: unit.uuid, label: unit.label, code: unit.code, parentLabel, depth, selectable })
      visit(unit.children ?? [], unit.label, depth + 1)
    }
  }
  visit(root.children ?? [], null, 0)
  return options
}

/**
 * The options a search leaves, still in tree order: each unit whose label or code
 * contains the query, the units above it (so it keeps its place in the tree), and
 * the units below it (so a region's name finds its branches). A blank query keeps all.
 */
export function filterLocationOptions(options: readonly LocationOption[], query: string): readonly LocationOption[] {
  const q = query.trim().toLocaleLowerCase()
  if (!q) return options
  const keep = new Set<number>()
  // Indexes of the current row's ancestors, by depth. Tree order puts each one
  // before its descendants.
  const path: number[] = []
  // Depth of the matching unit whose subtree we're in, if any.
  let matchedDepth: number | null = null
  options.forEach((o, i) => {
    path.length = o.depth
    if (matchedDepth !== null && o.depth <= matchedDepth) matchedDepth = null
    if (o.label.toLocaleLowerCase().includes(q) || o.code.toLocaleLowerCase().includes(q)) {
      for (const ancestor of path) keep.add(ancestor)
      matchedDepth ??= o.depth
    }
    if (matchedDepth !== null) keep.add(i)
    path.push(i)
  })
  return options.filter((_, i) => keep.has(i))
}

export const odoOrg = {
  /** The whole org tree from its root, as odo-org has it now (it doesn't cache). */
  async tree(): Promise<OrgUnitNode> {
    const response = await odoAuth.authFetch(`${BASE}/tree`)
    if (!response.ok) throw new Error(`odo-org answered ${response.status}`)
    return (await response.json()) as OrgUnitNode
  },
}
