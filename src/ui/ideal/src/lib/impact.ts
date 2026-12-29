import type { OrgNode } from "@/api/org"

/**
 * An idea's area of impact is one org unit (TODO Q6): the root means
 * system-wide, one of its children (a region) that whole area, anything
 * below a single place. The picker asks in two steps, as the prototype
 * did: where (system-wide or an area), then optionally which place in it.
 */
export const SYSTEM_WIDE = "system-wide"

export type ImpactChoice = {
  /** SYSTEM_WIDE, a child of the root's uuid, or null before a choice. */
  area: string | null
  /** A unit below the area, or null for all of it. */
  place: string | null
}

export const NO_CHOICE: ImpactChoice = { area: null, place: null }

/** Every unit below `area`, depth first, with its depth for indenting. */
export function placesIn(area: OrgNode): { node: OrgNode; depth: number }[] {
  const out: { node: OrgNode; depth: number }[] = []
  const walk = (node: OrgNode, depth: number) => {
    for (const child of node.children) {
      out.push({ node: child, depth })
      walk(child, depth + 1)
    }
  }
  walk(area, 0)
  return out
}

/** The uuid a choice stands for; null until an area is chosen. */
export function impactUuid(root: OrgNode, choice: ImpactChoice): string | null {
  if (choice.area === SYSTEM_WIDE) return root.uuid
  return choice.place ?? choice.area
}

/** The path from the root to `uuid`, both ends included, or null. */
function pathTo(node: OrgNode, uuid: string): OrgNode[] | null {
  if (node.uuid === uuid) return [node]
  for (const child of node.children) {
    const rest = pathTo(child, uuid)
    if (rest) return [node, ...rest]
  }
  return null
}

/** The choice that stands for `uuid`, for editing an idea. */
export function choiceFor(root: OrgNode, uuid: string): ImpactChoice {
  const path = pathTo(root, uuid)
  if (!path) return NO_CHOICE
  if (path.length === 1) return { area: SYSTEM_WIDE, place: null }
  return { area: path[1].uuid, place: path.length > 2 ? uuid : null }
}
