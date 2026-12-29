import { useLoaderData } from "react-router"

import { api } from "@/api/ideal"
import { me } from "@/auth/me"
import { PERMS } from "@/auth/perms"
import {
  ManagerCard,
  RoutingCard,
  TrackingCard,
} from "@/components/review/director"
import { MovesCard } from "@/components/review/moves"
import { NotesCard } from "@/components/review/notes"
import { DecisionsCard, PanelDecisionCard } from "@/components/review/panel"
import { useReview } from "@/routes/review"

/** Directors route and assign, so they need the departments and members. */
export async function loader() {
  await me.load()
  const departments = me.can(PERMS.REVIEW_MANAGE)
    ? (await api.departments(true)).rows
    : []
  return { departments }
}

/**
 * The workspace's overview: the stage moves open to the caller, the panel
 * decision when it's due, public notes and past decisions; for directors,
 * routing, the responsible manager and tracking.
 */
export function Component() {
  const { departments } = useLoaderData<typeof loader>()
  const { review, reload } = useReview()
  const director = review.role.director
  // Each form starts afresh from what the API holds after a save.
  const version = review.idea.updated_at
  return (
    <div
      className={
        director
          ? "grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]"
          : "flex max-w-[860px] flex-col gap-5"
      }
    >
      <div className="flex min-w-0 flex-col gap-5">
        <MovesCard review={review} onDone={reload} />
        {director && review.idea.stage === "panel_review" && (
          <PanelDecisionCard key={version} review={review} onDone={reload} />
        )}
        <NotesCard review={review} onDone={reload} />
        {review.decisions.length > 0 && (
          <DecisionsCard decisions={review.decisions} />
        )}
      </div>
      {director && (
        <div className="flex flex-col gap-5">
          <RoutingCard
            key={`routing-${version}`}
            review={review}
            departments={departments}
            onDone={reload}
          />
          <ManagerCard
            key={`manager-${version}`}
            review={review}
            departments={departments}
            onDone={reload}
          />
          <TrackingCard
            key={`tracking-${version}`}
            review={review}
            onDone={reload}
          />
        </div>
      )}
    </div>
  )
}
