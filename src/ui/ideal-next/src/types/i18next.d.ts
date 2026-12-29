// Type-checks every t("ns:key") call against the English source files.
import "i18next"
import type common from "@/locales/en/common.json"
import type nav from "@/locales/en/nav.json"
import type odo from "@/odo/locales/en.json"
import type settings from "@/locales/en/settings.json"
import type feed from "@/locales/en/feed.json"
import type idea from "@/locales/en/idea.json"

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common"
    resources: {
      common: typeof common
      nav: typeof nav
      odo: typeof odo
      settings: typeof settings
      feed: typeof feed
      idea: typeof idea
    }
  }
}
