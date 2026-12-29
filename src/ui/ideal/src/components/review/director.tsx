import { Loader2Icon } from "lucide-react"
import { useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { describeError } from "@/api/errors"
import { api, type Department, type ReviewDetail } from "@/api/ideal"
import {
  isPriority,
  PRIORITIES,
  type Priority,
} from "@/components/review/badges"
import { FormError, ReviewCard } from "@/components/review/card"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { isPathway, PATHWAYS, type Pathway } from "@/lib/moves"
import { isClosed, isStage } from "@/lib/stages"

const NONE = "none"

/** Save, toast, reload; a failure stays on the card. */
function useSave(onDone: () => void) {
  const { t } = useTranslation("review")
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const run = async (call: () => Promise<unknown>) => {
    setPending(true)
    setError(null)
    try {
      await call()
      toast.success(t("director.saved"))
      onDone()
    } catch (err) {
      setError(describeError(err))
    } finally {
      setPending(false)
    }
  }
  return { pending, error, run }
}

function SaveButton({ pending, label }: { pending: boolean; label: string }) {
  return (
    <Button
      type="submit"
      variant="outline"
      className="self-end"
      disabled={pending}
    >
      {pending && (
        <Loader2Icon data-icon="inline-start" className="animate-spin" />
      )}
      {label}
    </Button>
  )
}

/** Whether the idea is still in the workflow (routing and its manager change). */
function isOpen(stage: string) {
  return isStage(stage) && stage !== "launched" && !isClosed(stage)
}

/**
 * Which departments review the idea: one primary, more to co-review. The
 * idea shows in each one's queue and shares one private discussion.
 */
export function RoutingCard({
  review,
  departments,
  onDone,
}: {
  review: ReviewDetail
  departments: Department[]
  onDone: () => void
}) {
  const { t } = useTranslation("review")
  const routed = review.routings.map((r) => r.department.id)
  const [chosen, setChosen] = useState<number[]>(routed)
  const [primary, setPrimary] = useState<number | null>(
    review.routings.find((r) => r.department.is_primary)?.department.id ?? null
  )
  const { pending, error, run } = useSave(onDone)
  // Active departments, and any routed one since archived.
  const offered = departments.filter(
    (d) => d.is_active || routed.includes(d.id)
  )
  const open = isOpen(review.idea.stage)
  const effectivePrimary =
    primary !== null && chosen.includes(primary) ? primary : chosen[0]

  const toggle = (id: number, on: boolean) =>
    setChosen((c) => (on ? [...c, id] : c.filter((x) => x !== id)))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const ordered =
      effectivePrimary === undefined
        ? []
        : [effectivePrimary, ...chosen.filter((id) => id !== effectivePrimary)]
    void run(() => api.route(review.idea.id, review.idea.updated_at, ordered))
  }

  return (
    <ReviewCard
      id="routing"
      title={t("director.routing.title")}
      intro={open ? t("director.routing.intro") : t("director.routing.closed")}
    >
      {open && (
        <form onSubmit={submit} className="flex flex-col gap-4">
          <FieldSet>
            <FieldLegend variant="label">
              {t("director.routing.departments")}
            </FieldLegend>
            <div className="flex flex-col gap-2">
              {offered.map((d) => (
                <Field key={d.id} orientation="horizontal">
                  <Checkbox
                    id={`route-${d.id}`}
                    checked={chosen.includes(d.id)}
                    onCheckedChange={(v) => toggle(d.id, v === true)}
                  />
                  <FieldLabel htmlFor={`route-${d.id}`} className="font-normal">
                    {d.name}
                  </FieldLabel>
                </Field>
              ))}
            </div>
          </FieldSet>
          {chosen.length > 1 && (
            <Field>
              <FieldLabel htmlFor="route-primary">
                {t("director.routing.primary")}
              </FieldLabel>
              <Select
                value={
                  effectivePrimary === undefined
                    ? undefined
                    : String(effectivePrimary)
                }
                onValueChange={(v) => setPrimary(Number(v))}
              >
                <SelectTrigger id="route-primary">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {chosen.map((id) => (
                    <SelectItem key={id} value={String(id)}>
                      {offered.find((d) => d.id === id)?.name ?? id}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <FormError error={error} />
          <SaveButton pending={pending} label={t("director.routing.save")} />
        </form>
      )}
    </ReviewCard>
  )
}

/**
 * The responsible manager: a member of a department the idea is routed
 * to (TODO Q25).
 */
export function ManagerCard({
  review,
  departments,
  onDone,
}: {
  review: ReviewDetail
  departments: Department[]
  onDone: () => void
}) {
  const { t } = useTranslation("review")
  const current = review.idea.responsible_manager?.uuid ?? null
  const [manager, setManager] = useState<string | null>(current)
  const { pending, error, run } = useSave(onDone)
  const routed = new Set(review.routings.map((r) => r.department.id))
  const members = new Map<string, string>()
  for (const d of departments) {
    if (!routed.has(d.id)) continue
    for (const m of d.members)
      members.set(m.uuid, m.display_name ?? t("unknownPerson"))
  }
  const people = [...members].sort((a, b) => a[1].localeCompare(b[1]))
  const open = isOpen(review.idea.stage)

  return (
    <ReviewCard
      id="manager"
      title={t("director.manager.title")}
      intro={
        !open
          ? t("director.routing.closed")
          : routed.size === 0
            ? t("director.manager.routeFirst")
            : t("director.manager.intro")
      }
    >
      {open && routed.size > 0 && (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run(() =>
              api.setManager(review.idea.id, review.idea.updated_at, manager)
            )
          }}
          className="flex flex-col gap-4"
        >
          <Field>
            <FieldLabel htmlFor="manager">
              {t("director.manager.label")}
            </FieldLabel>
            <Select
              value={manager ?? NONE}
              onValueChange={(v) => setManager(v === NONE ? null : v)}
            >
              <SelectTrigger id="manager">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>
                  {t("director.manager.unassigned")}
                </SelectItem>
                {people.map(([uuid, name]) => (
                  <SelectItem key={uuid} value={uuid}>
                    {name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <FormError error={error} />
          <SaveButton pending={pending} label={t("director.manager.save")} />
        </form>
      )}
    </ReviewCard>
  )
}

/**
 * Tracking: priority, the next step's date (shown publicly), estimates
 * and the project's link; the pathway, once in implementation.
 */
export function TrackingCard({
  review,
  onDone,
}: {
  review: ReviewDetail
  onDone: () => void
}) {
  const { t } = useTranslation("review")
  const { t: ti } = useTranslation("idea")
  const idea = review.idea
  const inImplementation = idea.stage === "implementation"
  const [priority, setPriority] = useState<Priority>(
    isPriority(review.priority) ? review.priority : "medium"
  )
  const [nextStep, setNextStep] = useState(idea.next_step_on ?? "")
  const [start, setStart] = useState(idea.est_start ?? "")
  const [completion, setCompletion] = useState(idea.est_completion ?? "")
  const [url, setUrl] = useState(idea.project_url ?? "")
  const [pathway, setPathway] = useState<Pathway | null>(
    isPathway(idea.implementation_path) ? idea.implementation_path : null
  )
  const { pending, error, run } = useSave(onDone)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    void run(() =>
      api.tracking({
        id: idea.id,
        updated_at: idea.updated_at,
        priority,
        next_step_on: nextStep || null,
        est_start: start.trim() || null,
        est_completion: completion.trim() || null,
        project_url: url.trim() || null,
        // Changed only in implementation; elsewhere the API refuses one.
        implementation_path: inImplementation ? pathway : null,
      })
    )
  }

  return (
    <ReviewCard id="tracking" title={t("director.tracking.title")}>
      <form onSubmit={submit} className="flex flex-col gap-4">
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="tracking-priority">
              {t("meta.priority")}
            </FieldLabel>
            <Select
              value={priority}
              onValueChange={(v) => isPriority(v) && setPriority(v)}
            >
              <SelectTrigger id="tracking-priority">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PRIORITIES.map((p) => (
                  <SelectItem key={p} value={p}>
                    {t(`priority.${p}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field>
            <FieldLabel htmlFor="tracking-next">
              {t("director.tracking.nextStep")}
            </FieldLabel>
            <Input
              id="tracking-next"
              type="date"
              value={nextStep}
              aria-describedby="tracking-next-hint"
              onChange={(e) => setNextStep(e.target.value)}
            />
            <FieldDescription id="tracking-next-hint">
              {t("director.tracking.nextStepHint")}
            </FieldDescription>
          </Field>
          <Field>
            <FieldLabel htmlFor="tracking-start">
              {t("director.tracking.start")}
            </FieldLabel>
            <Input
              id="tracking-start"
              value={start}
              maxLength={60}
              placeholder={t("director.tracking.estimatePlaceholder")}
              onChange={(e) => setStart(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="tracking-completion">
              {t("director.tracking.completion")}
            </FieldLabel>
            <Input
              id="tracking-completion"
              value={completion}
              maxLength={60}
              placeholder={t("director.tracking.estimatePlaceholder")}
              onChange={(e) => setCompletion(e.target.value)}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="tracking-url">
              {t("director.tracking.url")}
            </FieldLabel>
            <Input
              id="tracking-url"
              type="url"
              value={url}
              placeholder="https://"
              aria-describedby="tracking-url-hint"
              onChange={(e) => setUrl(e.target.value)}
            />
            <FieldDescription id="tracking-url-hint">
              {t("director.tracking.urlHint")}
            </FieldDescription>
          </Field>
          {inImplementation && (
            <Field>
              <FieldLabel htmlFor="tracking-pathway">
                {t("moves.pathway")}
              </FieldLabel>
              <Select
                value={pathway ?? undefined}
                onValueChange={(v) => isPathway(v) && setPathway(v)}
              >
                <SelectTrigger id="tracking-pathway">
                  <SelectValue placeholder={t("moves.choosePathway")} />
                </SelectTrigger>
                <SelectContent>
                  {PATHWAYS.map((p) => (
                    <SelectItem key={p} value={p}>
                      {ti(`pathways.${p}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        </FieldGroup>
        <FormError error={error} />
        <SaveButton pending={pending} label={t("director.tracking.save")} />
      </form>
    </ReviewCard>
  )
}
