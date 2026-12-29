import "i18next"

import type admin from "@/locales/en/admin.json"
import type common from "@/locales/en/common.json"
import type feed from "@/locales/en/feed.json"
import type idea from "@/locales/en/idea.json"
import type login from "@/locales/en/login.json"
import type review from "@/locales/en/review.json"

// English is the source of truth for keys: a t() call with a key that
// is not in these files fails the typecheck.
declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common"
    resources: {
      admin: typeof admin
      common: typeof common
      feed: typeof feed
      idea: typeof idea
      login: typeof login
      review: typeof review
    }
  }
}
