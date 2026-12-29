import { odoAuth, OdoAuthError } from "@/odo/odo-auth"

/**
 * Requests as the signed-in user, through odoAuth.authFetch, for odo's APIs (odo-notify.ts,
 * odo-asset.ts) and the app's own: an Odo app's API sits behind the same gateway and
 * takes the same token.
 */

/** A refused or failed request: the HTTP status (0 when the API was never reached) and the error body odo's APIs send. */
export class OdoApiError extends Error {
  readonly status: number
  readonly code?: string
  readonly field?: string
  /** The body's message, when there was one; a page decides what people see. */
  readonly serverMessage?: string

  constructor(status: number, body: { code?: string; message?: string; field?: string } = {}) {
    super(body.message || (status ? `The API answered ${status}` : "The API could not be reached"))
    this.name = "OdoApiError"
    this.status = status
    this.code = body.code
    this.field = body.field
    this.serverMessage = body.message || undefined
  }
}

/**
 * authFetch, with every failure as an OdoApiError: a status other than 2xx, the token
 * refresh's own failure, or a network error (status 0). A 401 has already ended the
 * session, and the app is on its way to the sign-in page.
 */
export async function odoFetch(url: string, init: RequestInit = {}): Promise<Response> {
  let response: Response
  try {
    response = await odoAuth.authFetch(url, init)
  } catch (e) {
    if (e instanceof OdoAuthError) throw new OdoApiError(e.status, { code: e.code })
    throw new OdoApiError(0)
  }
  if (!response.ok) throw new OdoApiError(response.status, await response.json().catch(() => ({})))
  return response
}

/** POST a JSON body and read a JSON answer. */
export async function odoPost<T>(url: string, body: unknown = {}): Promise<T> {
  const response = await odoFetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
  return (await response.json()) as T
}

/** POST a multipart form (the browser sets its boundary) and read a JSON answer. */
export async function odoPostForm<T>(url: string, form: FormData): Promise<T> {
  return (await (await odoFetch(url, { method: "POST", body: form })).json()) as T
}
