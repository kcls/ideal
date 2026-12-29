import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { useTranslation } from "react-i18next"
import { Link } from "react-router"

import { Button } from "@/components/ui/button"

/**
 * Previous and next as links, so each page has an address. Nothing shows
 * for a single page.
 */
export function Paginator({
  page,
  pages,
  hrefFor,
}: {
  page: number
  pages: number
  hrefFor: (page: number) => string
}) {
  const { t } = useTranslation()
  if (pages <= 1) return null
  const step = (to: number, label: string, icon: React.ReactNode) =>
    to < 1 || to > pages ? (
      <Button variant="outline" disabled aria-label={label}>
        {icon}
      </Button>
    ) : (
      <Button asChild variant="outline" aria-label={label}>
        <Link to={hrefFor(to)}>{icon}</Link>
      </Button>
    )
  return (
    <nav
      aria-label={t("paging.label")}
      className="flex items-center justify-center gap-3"
    >
      {step(
        page - 1,
        t("paging.previous"),
        <ChevronLeftIcon className="rtl:rotate-180" />
      )}
      <span className="text-sm text-muted-foreground" aria-current="page">
        {t("paging.position", { page, pages })}
      </span>
      {step(
        page + 1,
        t("paging.next"),
        <ChevronRightIcon className="rtl:rotate-180" />
      )}
    </nav>
  )
}
