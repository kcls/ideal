import { LanguagesIcon, LogOutIcon, PaletteIcon } from "lucide-react"
import { useState } from "react"
import { useTranslation } from "react-i18next"
import { toast } from "sonner"

import { api } from "@/api/ideal"
import { describeError } from "@/api/errors"
import { me, useMe } from "@/auth/me"
import { PERMS } from "@/auth/perms"
import { session, useCurrentUser } from "@/auth/session"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { UI_LANGUAGES } from "@/i18n"
import { initials } from "@/lib/people"
import { isTheme, THEMES, useTheme } from "@/lib/theme"

type RoleKey = "admin" | "director" | "reviewer" | "staff"

/** The most senior IdeaL role the permissions imply, for the menu. */
export function roleOf(permissions: readonly string[]): RoleKey {
  if (permissions.includes(PERMS.SETTINGS_ADMIN)) return "admin"
  if (permissions.includes(PERMS.REVIEW_MANAGE)) return "director"
  if (permissions.includes(PERMS.REVIEW_ACCESS)) return "reviewer"
  return "staff"
}

/**
 * The account menu: who is signed in, the email preference, appearance,
 * and sign-out.
 */
export function UserMenu() {
  const { t, i18n } = useTranslation()
  const user = useCurrentUser()
  const current = useMe()
  const { theme, setTheme } = useTheme()
  const [saving, setSaving] = useState(false)
  // The shell renders only signed in; null is the instant after sign-out.
  if (!user || !current) return null
  const name =
    current.display_name ||
    user.display_name ||
    user.username ||
    t("user.unknown")
  const role = t(`user.roles.${roleOf(current.permissions)}`)

  const setEmail = async (on: boolean) => {
    setSaving(true)
    try {
      me.setPreferences(
        await api.updatePreferences({
          ...current.preferences,
          email_notifications: on,
        })
      )
      toast.success(t("user.preferencesSaved"))
    } catch (e) {
      toast.error(describeError(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-lg"
          className="rounded-full p-0"
          aria-label={t("user.menu", { name })}
          title={`${name} · ${role}`}
        >
          <span
            aria-hidden="true"
            className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground"
          >
            {initials(name)}
          </span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="truncate text-sm font-bold">{name}</div>
          <div className="truncate text-xs text-muted-foreground">{role}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={current.preferences.email_notifications}
          disabled={saving}
          // Keep the menu open, so the change is seen to take.
          onSelect={(e) => e.preventDefault()}
          onCheckedChange={(on) => void setEmail(on)}
        >
          {t("user.emailNotifications")}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <PaletteIcon />
            {t("user.theme")}
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup
              value={theme}
              onValueChange={(value) => isTheme(value) && setTheme(value)}
            >
              {THEMES.map((option) => (
                <DropdownMenuRadioItem key={option} value={option}>
                  {t(`theme.${option}`)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {UI_LANGUAGES.length > 1 && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <LanguagesIcon />
              {t("user.language")}
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuRadioGroup
                value={i18n.resolvedLanguage}
                onValueChange={(lng) => void i18n.changeLanguage(lng)}
              >
                {UI_LANGUAGES.map((lng) => (
                  <DropdownMenuRadioItem key={lng} value={lng}>
                    {t(`uiLanguages.${lng}`)}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onSelect={() => void session.logout()}
        >
          <LogOutIcon />
          {t("user.signOut")}
        </DropdownMenuItem>
        {import.meta.env.VITE_VERSION && (
          <div className="px-2 py-1 text-xs text-muted-foreground">
            {t("app.version", { version: import.meta.env.VITE_VERSION })}
          </div>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
