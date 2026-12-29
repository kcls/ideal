import { useTranslation } from "react-i18next"
import { Link, redirect, useLoaderData, useNavigate, type LoaderFunctionArgs } from "react-router"
import { api } from "@/api/ideal"
import { StageLabel } from "@/components/idea/stage-stepper"
import { Paginator } from "@/components/paginator"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { lastPage } from "@/lib/feed-state"
import { PERMS } from "@/lib/perms"
import { isStage } from "@/lib/stages"
import { useFormat } from "@/lib/use-format"
import { usePerm } from "@/odo/permissions"

/** Rows per page, as the shell's tables have. */
const PAGE_SIZE = 25

type Tab = "submitted" | "following"

function href(tab: Tab, page: number): string {
  return page > 1 ? `/my-ideas/${tab}?page=${page}` : `/my-ideas/${tab}`
}

export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url)
  const tab: Tab = url.pathname.endsWith("/following") ? "following" : "submitted"
  const pageParam = url.searchParams.get("page") ?? ""
  const page = /^\d+$/.test(pageParam) && Number(pageParam) > 1 ? Number(pageParam) : 1
  const result = await api.ideas({
    mine: tab === "submitted",
    following: tab === "following",
    sort_by: "updated",
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  })
  const pages = lastPage(result.total, PAGE_SIZE)
  if (page > pages) throw redirect(href(tab, pages))
  return { tab, page, pages, rows: result.rows, total: result.total }
}

/**
 * One tab of My ideas, as the shell's single-action grid: a row opens its idea (with
 * Ctrl or Cmd, in a new tab), and the title stays a real link for keyboards and screen
 * readers.
 */
export default function MyIdeasList() {
  const { tab, page, pages, rows, total } = useLoaderData<typeof loader>()
  const { t } = useTranslation("feed")
  const format = useFormat()
  const navigate = useNavigate()
  const canWrite = usePerm(PERMS.IDEA_WRITE, "root")

  if (rows.length === 0) {
    return (
      <Empty className="border border-dashed bg-card">
        <EmptyHeader>
          <EmptyDescription>{t(`mine.empty.${tab}`)}</EmptyDescription>
        </EmptyHeader>
        {tab === "submitted" && canWrite && (
          <EmptyContent>
            <Button asChild>
              <Link to="/ideas/new">{t("share")}</Link>
            </Button>
          </EmptyContent>
        )}
      </Empty>
    )
  }

  const open = (id: number, e: React.MouseEvent) => {
    // The title's own link, and selecting text, keep their behaviour.
    if ((e.target as HTMLElement).closest("a") || window.getSelection()?.toString()) return
    if (e.ctrlKey || e.metaKey) window.open(`${import.meta.env.BASE_URL}ideas/${id}`, "_blank", "noopener")
    else navigate(`/ideas/${id}`)
  }

  return (
    <div className="flex flex-col gap-4">
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {t("results.count", { count: total })}
      </p>
      <div className="rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="ps-4">{t("mine.columns.title")}</TableHead>
              <TableHead>{t("mine.columns.stage")}</TableHead>
              <TableHead className="text-end">{t("mine.columns.supporters")}</TableHead>
              <TableHead className="text-end">{t("mine.columns.comments")}</TableHead>
              <TableHead className="pe-4">{t("mine.columns.updated")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((idea) => (
              <TableRow key={idea.id} className="cursor-pointer" onClick={(e) => open(idea.id, e)}>
                <TableCell className="cell max-w-md ps-4 whitespace-normal">
                  <Link to={`/ideas/${idea.id}`} className="hover:underline underline-offset-4 [overflow-wrap:anywhere]">
                    {idea.title}
                  </Link>
                  <span className="block text-xs text-muted-foreground">{idea.category.name}</span>
                </TableCell>
                <TableCell className="cell">{isStage(idea.stage) && <StageLabel stage={idea.stage} />}</TableCell>
                <TableCell className="cell text-end tabular-nums">{format.count(idea.support_count)}</TableCell>
                <TableCell className="cell text-end tabular-nums">{format.count(idea.comment_count)}</TableCell>
                <TableCell className="cell pe-4 text-muted-foreground">
                  <time dateTime={idea.updated_at} title={format.dateTime(idea.updated_at)}>
                    {format.date(idea.updated_at)}
                  </time>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Paginator page={page} pages={pages} hrefFor={(p) => href(tab, p)} />
    </div>
  )
}
