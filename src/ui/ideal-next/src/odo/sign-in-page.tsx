import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react"
import { useTranslation } from "react-i18next"
import { replace, useLoaderData, useNavigate, type LoaderFunctionArgs } from "react-router"
import { ChevronDownIcon, CircleAlertIcon, InfoIcon, LogInIcon } from "lucide-react"
import { toast } from "sonner"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Spinner } from "@/components/ui/spinner"
import { FormError, RequiredMark } from "@/odo/form-bits"
import { OdoAuthError } from "@/odo/odo-auth"
import { displayName, firstName, session } from "@/odo/session"
import { parseReason, safeReturnTo } from "@/odo/sign-in"
import { cn } from "@/lib/utils"
import type odoText from "@/odo/locales/en.json"

type SignInError = keyof typeof odoText.signIn.errors

/** Why odo-auth refused an SSO sign-in it sent back here as ?error=<code>. */
const SSO_REFUSALS = ["account_inactive", "no_roles"] as const satisfies readonly SignInError[]

function ssoError(code: string | null): SignInError | null {
  if (code === null) return null
  return (SSO_REFUSALS as readonly string[]).includes(code) ? (code as SignInError) : "sso_failed"
}

// Redirects here replace the sign-in URL in history: its ?sso=1 works only once, so Back
// must never return to it.
export async function loader({ request }: LoaderFunctionArgs) {
  const params = new URL(request.url).searchParams
  const returnTo = safeReturnTo(params.get("returnTo"))

  let error = ssoError(params.get("error"))
  if (!error && session.isAuthenticated()) return replace(returnTo)
  if (!error && params.get("sso") === "1") {
    // Back from the identity provider with odo-auth's refresh cookie set. That is a full
    // page load, so startup has normally exchanged the cookie already; this is the retry.
    try {
      if (await session.completeSSOLogin()) return replace(returnTo)
    } catch {
      // Reported below.
    }
    error = "sso_failed"
  }

  // SSO is optional: if odo-auth can't list it, offer the username and password form.
  const ssoConfigs = await session.listSSOConfigs().catch(() => [])
  return { returnTo, reason: parseReason(params.get("reason")), error, ssoConfigs }
}

/**
 * Sign-in, outside the signed-in shell. The site's SSO options come from odo-auth;
 * the username and password form is shown directly when there are none, and is
 * otherwise collapsed behind a toggle. `brand` is the app's name and version, for the
 * header: the app's own sign-in route renders this page with them, beside `loader`.
 */
export function SignInPage({ brand }: { brand: ReactNode }) {
  const { t } = useTranslation("odo", { keyPrefix: "signIn" })
  const { returnTo, reason, error: loaderError, ssoConfigs } = useLoaderData<typeof loader>()
  const navigate = useNavigate()
  const hasSso = ssoConfigs.length > 0

  const [phase, setPhase] = useState<"idle" | "redirecting" | "password">("idle")
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<{ username?: string; password?: string }>({})
  const [error, setError] = useState<SignInError | null>(loaderError)
  const usernameRef = useRef<HTMLInputElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  // Back from the identity provider's page without signing in: the browser may restore
  // this page as it was left, mid-redirect.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => e.persisted && setPhase("idle")
    window.addEventListener("pageshow", onShow)
    return () => window.removeEventListener("pageshow", onShow)
  }, [])

  function onSso(spId: number) {
    setError(null)
    setPhase("redirecting")
    session.startSSOLogin(spId, returnTo)
  }

  async function onPasswordSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const username = String(data.get("username") ?? "").trim()
    const password = String(data.get("password") ?? "")
    const next = {
      username: username ? undefined : t("errors.usernameRequired"),
      password: password ? undefined : t("errors.passwordRequired"),
    }
    setFieldErrors(next)
    setError(null)
    if (next.username) return usernameRef.current?.focus()
    if (next.password) return passwordRef.current?.focus()
    setPhase("password")
    try {
      const user = await session.login(username, password)
      toast.success(t("signedInTitle"), { description: t("signedInBody", { name: firstName(displayName(user)) }) })
      navigate(returnTo, { replace: true })
    } catch (err) {
      setPhase("idle")
      // odo-auth answers 401 for a wrong password and for an inactive account alike, on
      // purpose. Anything else means sign-in itself isn't working.
      setError(err instanceof OdoAuthError && err.status === 401 ? "mismatch" : "unavailable")
      if (passwordRef.current) passwordRef.current.value = ""
      passwordRef.current?.focus()
    }
  }

  const passwordForm = (
    <form id="signin-password" noValidate onSubmit={onPasswordSubmit} className="space-y-5">
      <FieldGroup className="gap-4">
        <Field data-invalid={!!fieldErrors.username || undefined}>
          <FieldLabel htmlFor="signin-username">
            {t("username")}
            <RequiredMark />
          </FieldLabel>
          <Input
            ref={usernameRef}
            id="signin-username"
            name="username"
            autoComplete="username"
            required
            autoFocus
            aria-invalid={!!fieldErrors.username || undefined}
            aria-describedby={fieldErrors.username ? "signin-username-error" : undefined}
          />
          <FormError id="signin-username-error" message={fieldErrors.username} />
        </Field>
        <Field data-invalid={!!fieldErrors.password || undefined}>
          <FieldLabel htmlFor="signin-password-input">
            {t("password")}
            <RequiredMark />
          </FieldLabel>
          <Input
            ref={passwordRef}
            id="signin-password-input"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            aria-invalid={!!fieldErrors.password || undefined}
            aria-describedby={fieldErrors.password ? "signin-password-error" : undefined}
          />
          <FormError id="signin-password-error" message={fieldErrors.password} />
        </Field>
      </FieldGroup>
      <Button type="submit" variant={hasSso ? "outline" : "default"} className="w-full" disabled={phase !== "idle"}>
        {phase === "password" && <Spinner />}
        {t("submit")}
      </Button>
    </form>
  )

  return (
    <div data-sidebar="sidebar" className="min-h-svh bg-sidebar text-sidebar-foreground">
      <header className="flex h-14 items-center gap-2 px-3 ps-4 sm:px-5">
        {brand}
      </header>
      <main id="main" tabIndex={-1} className="min-h-[calc(100svh-3.5rem)] bg-background px-4 py-8 text-foreground outline-none sm:py-12 md:border-t">
        <div className="mx-auto max-w-md">
          {phase === "redirecting" ? (
            <div className="flex flex-col items-center gap-3 py-16 text-center" role="status">
              <Spinner className="size-6" />
              <h1 tabIndex={-1} className="text-xl font-bold outline-none">
                {t("redirecting")}
              </h1>
              <p className="text-sm text-muted-foreground">{t("redirectingHint")}</p>
            </div>
          ) : (
            <Card className="gap-6 p-6 sm:p-8">
              <div>
                <h1 tabIndex={-1} className="text-2xl font-bold tracking-tight outline-none">
                  {t("title")}
                </h1>
                <p className="mt-1 text-muted-foreground">{t("description")}</p>
              </div>

              {reason && !error && (
                <Alert variant="info" role="status">
                  <InfoIcon />
                  <AlertDescription className="text-foreground">{t(`reasons.${reason}`)}</AlertDescription>
                </Alert>
              )}

              {error && (
                <Alert variant="destructive">
                  <CircleAlertIcon />
                  <AlertDescription>{t(`errors.${error}`)}</AlertDescription>
                </Alert>
              )}

              {hasSso ? (
                <>
                  <div className="space-y-2">
                    {ssoConfigs.map((c, i) => (
                      <Button key={c.sp_id} size="lg" className="w-full" onClick={() => onSso(c.sp_id)} disabled={phase !== "idle"} autoFocus={i === 0}>
                        <LogInIcon aria-hidden="true" />
                        {t("sso", { label: c.label })}
                      </Button>
                    ))}
                  </div>
                  <div className="border-t pt-3">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="mx-auto flex text-muted-foreground"
                      aria-expanded={showPassword}
                      aria-controls="signin-password"
                      onClick={() => setShowPassword((v) => !v)}
                    >
                      {t("passwordToggle")}
                      <ChevronDownIcon className={cn("transition-transform", showPassword && "rotate-180")} aria-hidden="true" />
                    </Button>
                    {showPassword && <div className="mt-3">{passwordForm}</div>}
                  </div>
                </>
              ) : (
                passwordForm
              )}
            </Card>
          )}
        </div>
      </main>
    </div>
  )
}
