import type { LocationOption, OrgUnitNode } from "@/odo/odo-org"

/**
 * An idea's area of impact is one org unit (TODO Q6): the root means system-wide, a
 * region that whole area, anything below it one place. So, unlike a working location,
 * every unit can be chosen, groupings and the root included: the picker lists the root
 * first, as "System-wide", with the whole tree under it.
 */
export function impactOptions(root: OrgUnitNode, systemWide: string): LocationOption[] {
  const options: LocationOption[] = [{ uuid: root.uuid, label: systemWide, code: root.code, parentLabel: null, depth: 0, selectable: true }]
  const visit = (units: readonly OrgUnitNode[], parentLabel: string | null, depth: number) => {
    for (const unit of [...units].sort((a, b) => a.label.localeCompare(b.label))) {
      options.push({ uuid: unit.uuid, label: unit.label, code: unit.code, parentLabel, depth, selectable: true })
      visit(unit.children ?? [], unit.label, depth + 1)
    }
  }
  // The root's children name no parent: "System-wide" would read oddly as one.
  visit(root.children ?? [], null, 1)
  return options
}
