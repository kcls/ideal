import i18n from "@/i18n"
import { OdoApiError } from "@/odo/odo-api"
import { UnsupportedFileError } from "@/odo/odo-asset"
import { ACCEPTED_LIST } from "@/lib/files"

/**
 * An API error code with a friendlier message than the server's: one with an
 * `errors.codes.*` string in common.json. Codes a page explains better in context are
 * handled there.
 */
function codeMessage(code: string | undefined): string | null {
  const key = `errors.codes.${code}`
  // Built at run time, so it can't be checked against common.json's typed keys;
  // exists() has just checked it.
  return code && i18n.exists(key) ? (i18n.t as (k: string) => string)(key) : null
}

function statusMessage(status: number): string {
  const { t } = i18n
  switch (status) {
    case 0:
      return t("errors.status.unreachable")
    case 400:
      return t("errors.status.badRequest")
    case 403:
      return t("errors.status.forbidden")
    case 404:
      return t("errors.status.notFound")
    case 409:
      return t("errors.status.conflict")
    case 413:
      return t("errors.status.tooLarge")
    default:
      return status >= 500 ? t("errors.status.server") : t("errors.status.other")
  }
}

/**
 * Any thrown value as a message for people: a known code's, then the server's own,
 * then one for the status.
 */
export function describeError(err: unknown): string {
  const { t } = i18n
  if (err instanceof UnsupportedFileError) return t("errors.unsupportedFile", { name: err.fileName, types: ACCEPTED_LIST })
  if (err instanceof OdoApiError) return codeMessage(err.code) ?? err.serverMessage ?? statusMessage(err.status)
  return t("errors.unexpected")
}
