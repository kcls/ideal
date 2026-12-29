import { cn } from "cn"
import { useTranslation } from "react-i18next"

/** The prototype's mark: an "i" on an accent tile. */
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-[34px] shrink-0 items-center justify-center rounded-[11px] bg-primary text-lg font-extrabold text-primary-foreground",
        className
      )}
    >
      i
    </span>
  )
}

/** The mark and the name, as the top bar and the sign-in page show them. */
export function Brand({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <span className={cn("flex items-center gap-2.5", className)}>
      <BrandMark />
      <span className="text-lg font-extrabold tracking-tight">
        {t("app.name")}
      </span>
    </span>
  )
}
