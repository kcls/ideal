import i18n from "i18next"
import { initReactI18next } from "react-i18next"
import resourcesToBackend from "i18next-resources-to-backend"

export const defaultNS = "common"
export const supportedLngs = ["en"] as const

// Source strings live in src/locales/<lng>/<namespace>.json and load on demand,
// so each page only pulls the namespaces it uses. The odo namespace is src/odo's own,
// in src/odo/locales/<lng>.json.
i18n
  .use(
    resourcesToBackend((lng: string, ns: string) =>
      ns === "odo" ? import(`./odo/locales/${lng}.json`) : import(`./locales/${lng}/${ns}.json`),
    ),
  )
  .use(initReactI18next)
  .init({
    lng: "en",
    fallbackLng: "en",
    supportedLngs: [...supportedLngs],
    ns: ["common", "nav", "odo"],
    defaultNS,
    interpolation: { escapeValue: false }, // React already escapes
  })

// Keep <html lang> and dir in sync so RTL languages can be added later.
function syncDocument(lng: string) {
  document.documentElement.lang = lng
  document.documentElement.dir = i18n.dir(lng)
}
i18n.on("languageChanged", syncDocument)
syncDocument(i18n.language || "en")

export default i18n
