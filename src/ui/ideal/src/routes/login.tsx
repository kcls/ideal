import {
  Loader2Icon,
  LogInIcon,
  RocketIcon,
  TriangleAlertIcon,
  LightbulbIcon,
  UsersIcon,
} from "lucide-react"
import { useState, type FormEvent } from "react"
import { useTranslation } from "react-i18next"
import {
  redirect,
  useLoaderData,
  useNavigate,
  type LoaderFunctionArgs,
} from "react-router"

import { session } from "@/auth/session"
import { Brand, BrandMark } from "@/components/brand"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldSeparator,
} from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { loadNamespaces } from "@/i18n"
import { safeRedirectTarget } from "@/lib/loader"

/** SAML callback failures arrive as ?error=<code>. */
const SAML_ERRORS = [
  "account_inactive",
  "no_roles",
  "saml_auth_failed",
  "saml_no_token",
  "saml_token_invalid",
] as const
type SamlError = (typeof SAML_ERRORS)[number]
type LoginError = SamlError | "generic"

function loginError(code: string | null): LoginError | null {
  if (code === null) return null
  return SAML_ERRORS.includes(code as SamlError)
    ? (code as SamlError)
    : "generic"
}

export async function loader({ request }: LoaderFunctionArgs) {
  const params = new URL(request.url).searchParams
  const redirectTo = safeRedirectTarget(params.get("redirect_to"))
  await loadNamespaces("login")

  let error = loginError(params.get("error"))
  if (!error && params.get("sso") === "1") {
    // The SAML ACS set the HttpOnly refresh cookie and sent the user
    // back here; exchange it for an access token.
    try {
      await session.completeSamlLogin()
      return redirect(redirectTo)
    } catch {
      error = "saml_token_invalid"
    }
  } else if (!error && session.isAuthenticated()) {
    return redirect(redirectTo)
  }

  // SSO is optional; failures fall back to the local login form.
  const ssoConfigs = await session.listSSOConfigs().catch((err) => {
    console.error("Failed to fetch SSO configs:", err)
    return []
  })

  return {
    redirectTo,
    ssoConfigs,
    error,
    sessionExpired: params.get("session_expired") === "1",
  }
}

const POINTS = [
  { key: "share", Icon: LightbulbIcon },
  { key: "launch", Icon: RocketIcon },
  { key: "together", Icon: UsersIcon },
] as const

/** The prototype's sign-in: its pitch on a violet panel, the form beside. */
function Pitch() {
  const { t } = useTranslation("login")
  const { t: tc } = useTranslation()
  return (
    <section className="flex flex-col justify-between gap-10 bg-[linear-gradient(150deg,#6248e0,#3d2aa0)] p-8 text-white md:w-[46%] md:p-11 contrast:bg-primary contrast:bg-none">
      <span className="flex items-center gap-2.5">
        <BrandMark className="bg-white text-[#4a34c0]" />
        <span className="text-xl font-extrabold tracking-tight">
          {tc("app.name")}
        </span>
      </span>
      <div className="flex flex-col gap-5">
        <p className="text-3xl leading-tight font-extrabold tracking-tight md:text-[34px]">
          {t("headline")}
        </p>
        <p className="max-w-md text-[15px] text-white/85">{t("pitch")}</p>
        <ul className="flex flex-col gap-3">
          {POINTS.map(({ key, Icon }) => (
            <li key={key} className="flex items-center gap-3 font-semibold">
              <span className="flex size-9 items-center justify-center rounded-xl bg-white/15">
                <Icon aria-hidden="true" className="size-4.5" />
              </span>
              {t(`points.${key}`)}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-sm text-white/85">{t("footer")}</p>
    </section>
  )
}

export function Component() {
  const {
    redirectTo,
    ssoConfigs,
    error: initialError,
    sessionExpired,
  } = useLoaderData<typeof loader>()
  const { t } = useTranslation("login")
  const navigate = useNavigate()
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState<LoginError | "credentials" | null>(
    initialError
  )
  const [pending, setPending] = useState(false)
  // When SSO is available, the local form stays behind a link.
  const [showLocal, setShowLocal] = useState(false)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setError(null)
    setPending(true)
    try {
      await session.login(username, password)
      navigate(redirectTo, { replace: true })
    } catch {
      setError("credentials")
      setPending(false)
    }
  }

  const ssoLogin = async (spId: number) => {
    setError(null)
    setPending(true)
    try {
      await session.startSSOLogin(spId, redirectTo === "/" ? null : redirectTo)
    } catch (err) {
      console.error("SSO login failed:", err)
      setError("saml_auth_failed")
      setPending(false)
    }
  }

  const hasSso = ssoConfigs.length > 0

  return (
    <div className="flex min-h-svh flex-col bg-card md:flex-row">
      <Pitch />
      <main className="flex flex-1 items-center justify-center p-6 md:p-10">
        <div className="flex w-full max-w-[340px] flex-col gap-5">
          <Brand className="md:hidden" />
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight">
              {t("title")}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("subtitle")}
            </p>
          </div>
          {sessionExpired && !error && (
            <Alert>
              <AlertDescription>{t("sessionExpired")}</AlertDescription>
            </Alert>
          )}
          {error && (
            <Alert variant="destructive">
              <TriangleAlertIcon />
              <AlertDescription>{t(`errors.${error}`)}</AlertDescription>
            </Alert>
          )}

          {ssoConfigs.map((config) => (
            <Button
              key={config.sp_id}
              size="lg"
              className="shadow-primary"
              disabled={pending}
              onClick={() => void ssoLogin(config.sp_id)}
            >
              <LogInIcon data-icon="inline-start" />
              {t("ssoButton", { label: config.label })}
            </Button>
          ))}

          {hasSso && !showLocal ? (
            <Button
              variant="link"
              className="self-center"
              onClick={() => setShowLocal(true)}
            >
              {t("showLocal")}
            </Button>
          ) : (
            <form onSubmit={submit} className="contents">
              {hasSso && (
                <FieldSeparator className="[&>span]:bg-card">
                  {t("or")}
                </FieldSeparator>
              )}
              <FieldGroup>
                <Field>
                  <FieldLabel htmlFor="login-username">
                    {t("username")}
                  </FieldLabel>
                  <Input
                    id="login-username"
                    autoComplete="username"
                    required
                    autoFocus={!hasSso}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="login-password">
                    {t("password")}
                  </FieldLabel>
                  <Input
                    id="login-password"
                    type="password"
                    autoComplete="current-password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                </Field>
                <Button
                  type="submit"
                  size="lg"
                  className="shadow-primary"
                  disabled={pending || !username || !password}
                >
                  {pending && (
                    <Loader2Icon
                      data-icon="inline-start"
                      className="animate-spin"
                    />
                  )}
                  {t("submit")}
                </Button>
              </FieldGroup>
            </form>
          )}
          <p className="text-center text-xs text-muted-foreground">
            {t("restricted")}
          </p>
        </div>
      </main>
    </div>
  )
}
