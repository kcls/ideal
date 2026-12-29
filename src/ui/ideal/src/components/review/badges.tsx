import { AlertTriangleIcon, ClockIcon } from "lucide-react"
import { useTranslation } from "react-i18next"

import type { DueFilter } from "@/api/ideal"
import { Badge } from "@/components/ui/badge"

/** A feasibility review's due status, in words as well as colour. */
export function DueBadge({ status }: { status: DueFilter }) {
  const { t } = useTranslation("review")
  return status === "overdue" ? (
    <Badge variant="destructive">
      <AlertTriangleIcon data-icon="inline-start" />
      {t("due.overdue")}
    </Badge>
  ) : (
    <Badge variant="outline" className="border-warning text-warning">
      <ClockIcon data-icon="inline-start" />
      {t("due.due_soon")}
    </Badge>
  )
}

export const PRIORITIES = ["high", "medium", "low"] as const
export type Priority = (typeof PRIORITIES)[number]

export const isPriority = (v: string): v is Priority =>
  (PRIORITIES as readonly string[]).includes(v)

export function PriorityLabel({ priority }: { priority: string }) {
  const { t } = useTranslation("review")
  return <>{isPriority(priority) ? t(`priority.${priority}`) : priority}</>
}
