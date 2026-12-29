import { cn } from "cn"
import { useTranslation } from "react-i18next"
import {
  Link,
  redirect,
  useLoaderData,
  useNavigate,
  type LoaderFunctionArgs,
} from "react-router"

import { api, type DueFilter, type QueueRow, type QueueSort } from "@/api/ideal"
import { me } from "@/auth/me"
import { PERMS } from "@/auth/perms"
import { DueBadge, PriorityLabel } from "@/components/review/badges"
import { Paginator } from "@/components/paginator"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { useFormat } from "@/hooks/use-format"
import { loadNamespaces } from "@/i18n"
import {
  DUES,
  PAGE_SIZE,
  queueHref,
  queueRequest,
  readQueueState,
  SORTS,
  TABS,
  updateQueue,
  type QueueState,
} from "@/lib/queue-state"
import { isStage, TONE_CLASSES, toneOf } from "@/lib/stages"

/** Radix Select can't hold an empty value. */
const ANY = "any"

export async function loader({ request }: LoaderFunctionArgs) {
  const [, caller] = await Promise.all([loadNamespaces("review"), me.load()])
  const director = caller.permissions.includes(PERMS.REVIEW_MANAGE)
  const state = readQueueState(new URL(request.url).searchParams, director)
  const [page, departments] = await Promise.all([
    api.queue(queueRequest(state)),
    api.departments(),
  ])
  const pages = Math.max(1, Math.ceil(page.total / PAGE_SIZE))
  if (state.page > pages) throw redirect(queueHref({ ...state, page: pages }))
  return {
    state,
    director,
    rows: page.rows as QueueRow[],
    total: page.total,
    pages,
    // A reviewer's tab filters by their own departments only.
    departments: departments.rows
      .filter((d) => state.tab !== "mine" || d.mine)
      .map((d) => ({ id: d.id, name: d.name })),
  }
}

function Filters({
  state,
  departments,
}: {
  state: QueueState
  departments: { id: number; name: string }[]
}) {
  const { t } = useTranslation("review")
  const navigate = useNavigate()
  const go = (patch: Partial<QueueState>) =>
    navigate(queueHref(updateQueue(state, patch)))
  return (
    <div
      role="group"
      aria-label={t("queue.filters")}
      className="flex flex-wrap gap-2"
    >
      {departments.length > 1 && (
        <Select
          value={state.department === null ? ANY : String(state.department)}
          onValueChange={(v) =>
            go({ department: v === ANY ? null : Number(v) })
          }
        >
          <SelectTrigger aria-label={t("queue.department")} className="bg-card">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{t("queue.anyDepartment")}</SelectItem>
            {departments.map((d) => (
              <SelectItem key={d.id} value={String(d.id)}>
                {d.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <Select
        value={state.due ?? ANY}
        onValueChange={(v) => go({ due: v === ANY ? null : (v as DueFilter) })}
      >
        <SelectTrigger aria-label={t("queue.due")} className="bg-card">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>{t("queue.anyDue")}</SelectItem>
          {DUES.map((due) => (
            <SelectItem key={due} value={due}>
              {t(`due.${due}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={state.sort ?? "due"}
        onValueChange={(v) =>
          go({ sort: v === "due" ? null : (v as QueueSort) })
        }
      >
        <SelectTrigger aria-label={t("queue.sort")} className="bg-card">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {SORTS.map((sort) => (
            <SelectItem key={sort} value={sort}>
              {t(`queue.sorts.${sort}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function QueueTable({ rows }: { rows: QueueRow[] }) {
  const { t } = useTranslation("review")
  const { t: tc } = useTranslation()
  const format = useFormat()
  return (
    <div className="overflow-x-auto rounded-[20px] border bg-card shadow-card">
      <Table>
        <TableCaption className="sr-only">{t("queue.caption")}</TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead>{t("queue.columns.idea")}</TableHead>
            <TableHead>{t("queue.columns.stage")}</TableHead>
            <TableHead>{t("queue.columns.departments")}</TableHead>
            <TableHead>{t("queue.columns.manager")}</TableHead>
            <TableHead>{t("queue.columns.due")}</TableHead>
            <TableHead>{t("queue.columns.priority")}</TableHead>
            <TableHead>{t("queue.columns.since")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => {
            const tone = isStage(row.stage)
              ? TONE_CLASSES[toneOf(row.stage)]
              : null
            return (
              <TableRow key={row.id}>
                <TableCell className="max-w-[320px] whitespace-normal">
                  <Link
                    to={`/review/${row.id}`}
                    className="font-bold text-link underline-offset-4 hover:underline"
                  >
                    {row.title}
                  </Link>
                  <span className="block text-xs text-muted-foreground">
                    {t("queue.by", {
                      name: row.author.display_name ?? t("unknownPerson"),
                    })}
                  </span>
                </TableCell>
                <TableCell>
                  {isStage(row.stage) && tone ? (
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 text-xs font-bold",
                        tone.text
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn("size-2 rounded-full", tone.fill)}
                      />
                      {tc(`stages.${row.stage}`)}
                    </span>
                  ) : (
                    row.stage
                  )}
                </TableCell>
                <TableCell className="text-sm whitespace-normal">
                  {row.departments.length > 0
                    ? row.departments.map((d) => d.name).join(", ")
                    : t("notRouted")}
                </TableCell>
                <TableCell className="text-sm">
                  {row.responsible_manager?.display_name ??
                    (row.responsible_manager ? t("unknownPerson") : "—")}
                </TableCell>
                <TableCell className="text-sm">
                  {row.feasibility_due_on &&
                  row.stage === "feasibility_review" ? (
                    <span className="flex flex-col items-start gap-1">
                      {format.day(row.feasibility_due_on)}
                      {row.due_status && <DueBadge status={row.due_status} />}
                    </span>
                  ) : (
                    "—"
                  )}
                </TableCell>
                <TableCell className="text-sm">
                  <PriorityLabel priority={row.priority} />
                </TableCell>
                <TableCell className="text-sm">
                  {format.date(row.stage_entered_at)}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
      </Table>
    </div>
  )
}

/** The review queue: the ideas in review that are this caller's to see. */
export function Component() {
  const { state, director, rows, total, pages, departments } =
    useLoaderData<typeof loader>()
  const { t } = useTranslation("review")
  const tabs = director ? TABS : []
  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-1">
        <h1 className="text-[26px] font-extrabold tracking-tight">
          {t("queue.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("queue.subtitle")}</p>
      </header>
      {tabs.length > 0 && (
        <nav aria-label={t("queue.tabs")}>
          <ul className="flex flex-wrap gap-1">
            {tabs.map((tab) => (
              <li key={tab}>
                <Link
                  to={queueHref(updateQueue(state, { tab }))}
                  aria-current={state.tab === tab ? "page" : undefined}
                  className={cn(
                    "inline-flex rounded-full px-3.5 py-1.5 text-[13px] font-bold",
                    state.tab === tab
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {t(`queue.tab.${tab}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <Filters state={state} departments={departments} />
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {t("queue.count", { count: total })}
      </p>
      {rows.length === 0 ? (
        <Empty className="rounded-[20px] border border-dashed bg-card">
          <EmptyHeader>
            <EmptyDescription>{t(`queue.empty.${state.tab}`)}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <QueueTable rows={rows} />
      )}
      <Paginator
        page={state.page}
        pages={pages}
        hrefFor={(page) => queueHref({ ...state, page })}
      />
    </div>
  )
}
