import { useTranslation } from "react-i18next"

import type { OrgNode } from "@/api/org"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { placesIn, SYSTEM_WIDE, type ImpactChoice } from "@/lib/impact"

/** Radix Select can't hold an empty value. */
const ALL = "all"

/**
 * Where an idea would start, in two steps as the prototype asked: the
 * whole system or an area (the root's children), then optionally one
 * place in that area. The first select carries `id`, for the label.
 */
export function ImpactPicker({
  id,
  root,
  value,
  onChange,
  invalid,
  describedBy,
}: {
  id: string
  root: OrgNode
  value: ImpactChoice
  onChange: (choice: ImpactChoice) => void
  invalid: boolean
  describedBy?: string
}) {
  const { t } = useTranslation("idea")
  const area = root.children.find((c) => c.uuid === value.area)
  const places = area ? placesIn(area) : []
  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Select
        value={value.area ?? undefined}
        onValueChange={(next) => onChange({ area: next, place: null })}
      >
        <SelectTrigger
          id={id}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          className="sm:w-64"
        >
          <SelectValue placeholder={t("form.impact.where")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={SYSTEM_WIDE}>
            {t("form.impact.systemWide", { name: root.label })}
          </SelectItem>
          {root.children.map((child) => (
            <SelectItem key={child.uuid} value={child.uuid}>
              {child.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {area && places.length > 0 && (
        <Select
          value={value.place ?? ALL}
          onValueChange={(next) =>
            onChange({ area: area.uuid, place: next === ALL ? null : next })
          }
        >
          <SelectTrigger
            aria-label={t("form.impact.place", { area: area.label })}
            className="sm:w-64"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>
              {t("form.impact.allOf", { area: area.label })}
            </SelectItem>
            {places.map(({ node, depth }) => (
              <SelectItem
                key={node.uuid}
                value={node.uuid}
                style={{ paddingInlineStart: `${0.5 + depth}rem` }}
              >
                {node.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  )
}
