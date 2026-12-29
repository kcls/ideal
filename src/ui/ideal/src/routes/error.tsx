import { LockIcon, TriangleAlertIcon } from "lucide-react"
import { useTranslation } from "react-i18next"
import { isRouteErrorResponse, Link, useRouteError } from "react-router"

import { session } from "@/auth/session"
import { NO_APP_ACCESS } from "@/lib/loader"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"

export function RouteError() {
  const error = useRouteError()
  const { t } = useTranslation()
  const notFound = isRouteErrorResponse(error) && error.status === 404
  const forbidden = isRouteErrorResponse(error) && error.status === 403
  if (forbidden && error.data === NO_APP_ACCESS) {
    // Home is behind the same check, so the way out is signing out.
    return (
      <Empty className="min-h-svh">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LockIcon />
          </EmptyMedia>
          <EmptyTitle>
            <h1>{t("errors.noAccessTitle")}</h1>
          </EmptyTitle>
          <EmptyDescription>{t("errors.noAccessBody")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button variant="outline" onClick={() => void session.logout()}>
            {t("user.signOut")}
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  if (forbidden) {
    // Another page of the app: the way out is back.
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LockIcon />
          </EmptyMedia>
          <EmptyTitle>
            <h1>{t("errors.forbiddenTitle")}</h1>
          </EmptyTitle>
          <EmptyDescription>{t("errors.forbiddenBody")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline">
            <Link to="/">{t("errors.backHome")}</Link>
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  if (!notFound) console.error(error)
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <TriangleAlertIcon />
        </EmptyMedia>
        <EmptyTitle>
          <h1>
            {notFound ? t("errors.notFoundTitle") : t("errors.genericTitle")}
          </h1>
        </EmptyTitle>
        <EmptyDescription>
          {notFound ? t("errors.notFoundBody") : t("errors.genericBody")}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button asChild variant="outline">
          <Link to="/">{t("errors.backHome")}</Link>
        </Button>
      </EmptyContent>
    </Empty>
  )
}
