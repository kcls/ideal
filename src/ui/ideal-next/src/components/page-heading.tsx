import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** The single h1 for a page. AppShell moves focus here after navigation between pages. */
export function PageHeading({
  title,
  description,
  children,
  centered = false,
  className,
}: {
  title: ReactNode
  description?: ReactNode
  children?: ReactNode
  /** Centre the heading block (e.g. the dashboard welcome). */
  centered?: boolean
  className?: string
}) {
  return (
    <div className={cn("flex flex-wrap items-end gap-4", centered ? "justify-center text-center" : "justify-between", className)}>
      <div className="min-w-0">
        <h1 tabIndex={-1} className="text-3xl font-bold tracking-tight outline-none">
          {title}
        </h1>
        {description && <p className={cn("mt-2 max-w-2xl text-muted-foreground", centered && "mx-auto")}>{description}</p>}
      </div>
      {children}
    </div>
  )
}
