import { useTranslation } from "react-i18next"
import { Link } from "react-router"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { Button } from "@/components/ui/button"

/** Previous and next as links, so each page has an address. Nothing shows for a single page. */
export function Paginator({ page, pages, hrefFor }: { page: number; pages: number; hrefFor: (page: number) => string }) {
  const { t } = useTranslation()
  if (pages <= 1) return null
  const step = (to: number, label: string, icon: React.ReactNode) =>
    to < 1 || to > pages ? (
      <Button variant="outline" size="icon" disabled aria-label={label}>
        {icon}
      </Button>
    ) : (
      <Button asChild variant="outline" size="icon">
        <Link to={hrefFor(to)} aria-label={label}>
          {icon}
        </Link>
      </Button>
    )
  return (
    <nav aria-label={t("pagination.label")} className="flex items-center justify-center gap-3">
      {step(page - 1, t("pagination.previousLabel"), <ChevronLeftIcon className="rtl:rotate-180" aria-hidden="true" />)}
      <span className="text-sm text-muted-foreground tabular-nums" aria-current="page">
        {t("pagination.position", { page, pages })}
      </span>
      {step(page + 1, t("pagination.nextLabel"), <ChevronRightIcon className="rtl:rotate-180" aria-hidden="true" />)}
    </nav>
  )
}
