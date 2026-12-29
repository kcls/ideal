import i18n from "@/i18n"

import { UnsupportedFileError } from "./assets"
import { ApiRequestError } from "./client"
import { ACCEPTED_LIST } from "@/lib/files"

/**
 * An API error code with a friendlier message than the server's text: one
 * with an `errors.codes.*` string in locales/en/common.json. Codes a page
 * explains better in context are handled there.
 */
function codeMessage(code: string | undefined): string | null {
  const key = `errors.codes.${code}`
  // The key is built at run time, so it cannot be checked against
  // common.json's typed keys; exists() has just checked it.
  return code && i18n.exists(key)
    ? (i18n.t as (k: string) => string)(key)
    : null
}

function statusMessage(status: number): string {
  const { t } = i18n
  switch (status) {
    case 400:
      return t("errors.status.badRequest")
    case 401:
      return t("errors.status.unauthorized")
    case 403:
      return t("errors.status.forbidden")
    case 404:
      return t("errors.status.notFound")
    case 409:
      return t("errors.status.conflict")
    case 413:
      return t("errors.status.tooLarge")
    default:
      return status >= 500
        ? t("errors.status.server")
        : t("errors.status.other")
  }
}

/**
 * Turn any thrown value into a user-facing message. Prefers a known-code
 * message, then the server-supplied message, then a status-based fallback.
 */
export function describeError(err: unknown): string {
  const { t } = i18n
  if (err instanceof UnsupportedFileError) {
    return t("errors.unsupportedFile", {
      name: err.fileName,
      types: ACCEPTED_LIST,
    })
  }
  if (err instanceof ApiRequestError) {
    const known = codeMessage(err.code)
    if (known) return known
    if (err.serverMessage) return err.serverMessage
    return statusMessage(err.status)
  }
  return t("errors.unexpected")
}
