import type { ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { isRouteErrorResponse, Link, useLocation, useRouteError } from "react-router"
import { FileQuestionIcon, LockIcon, MapPinIcon, TriangleAlertIcon, type LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import type { Refusal } from "@/odo/permissions"
import { session, useCurrentUser } from "@/odo/session"

export function RouteError() {
  const { t } = useTranslation("odo")
  const error = useRouteError()
  if (isRouteErrorResponse(error) && error.status === 403) {
    const refusal = (error.data as { refusal?: Refusal } | undefined)?.refusal
    if (refusal === "no-working-location") {
      return <ErrorState icon={MapPinIcon} title={t("errors.noLocationTitle")} body={t("errors.noLocationBody")} action={<LocationLink label={t("errors.chooseLocation")} />} />
    }
    if (refusal === "not-here") {
      return (
        <ErrorState
          icon={LockIcon}
          title={t("errors.forbiddenTitle")}
          body={t("errors.forbiddenHereBody")}
          action={
            <>
              <LocationLink label={t("errors.changeLocation")} />
              <SignOutButton />
            </>
          }
        />
      )
    }
    return <ErrorState icon={LockIcon} title={t("errors.forbiddenTitle")} body={t("errors.forbiddenBody")} action={<SignOutButton />} />
  }
  if (isRouteErrorResponse(error) && error.status === 404) {
    return <ErrorState icon={FileQuestionIcon} title={t("errors.notFoundTitle")} body={t("errors.notFoundBody")} />
  }
  return <ErrorState icon={TriangleAlertIcon} title={t("errors.genericTitle")} body={t("errors.genericBody")} />
}

function LocationLink({ label }: { label: string }) {
  return (
    <Button asChild>
      <Link to="/settings/location">{label}</Link>
    </Button>
  )
}

/**
 * Where a refusal says the account lacks the permission: another account may hold it.
 * Signing out opens the sign-in page (start.ts).
 */
function SignOutButton() {
  const { t } = useTranslation("odo")
  const user = useCurrentUser()
  if (!user) return null
  return (
    <Button variant="outline" onClick={() => void session.logout()}>
      {t("errors.signOut")}
    </Button>
  )
}

/** For errors outside the signed-in shell (the sign-in page), with no chrome around them. */
export function RootRouteError() {
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <RouteError />
    </main>
  )
}

/** An error in place of a page; `action` goes before the link home, which the home page itself leaves out. */
export function ErrorState({ icon: Icon, title, body, action }: { icon: LucideIcon; title: string; body: string; action?: ReactNode }) {
  const { t } = useTranslation("odo")
  const atHome = useLocation().pathname === "/"
  return (
    <Empty className="border">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon aria-hidden="true" />
        </EmptyMedia>
        <EmptyTitle>
          <h1 tabIndex={-1} className="outline-none">{title}</h1>
        </EmptyTitle>
        <EmptyDescription>{body}</EmptyDescription>
      </EmptyHeader>
      {(action || !atHome) && (
        <EmptyContent>
          <div className="flex flex-wrap justify-center gap-2">
            {action}
            {!atHome && (
              <Button asChild variant="outline">
                <Link to="/">{t("errors.backHome")}</Link>
              </Button>
            )}
          </div>
        </EmptyContent>
      )}
    </Empty>
  )
}
