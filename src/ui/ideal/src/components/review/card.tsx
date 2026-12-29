import type { ReactNode } from "react"

/** A titled card in the review workspace. */
export function ReviewCard({
  id,
  title,
  intro,
  children,
}: {
  id: string
  title: string
  intro?: ReactNode
  children: ReactNode
}) {
  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="flex flex-col gap-4 rounded-[20px] border bg-card p-5 shadow-card"
    >
      <div className="flex flex-col gap-1">
        <h2 id={`${id}-heading`} className="text-base font-extrabold">
          {title}
        </h2>
        {intro && <p className="text-sm text-muted-foreground">{intro}</p>}
      </div>
      {children}
    </section>
  )
}

/** A failure under a form, read out when it appears. */
export function FormError({ error }: { error: string | null }) {
  if (!error) return null
  return (
    <p role="alert" className="text-sm font-semibold text-destructive">
      {error}
    </p>
  )
}
