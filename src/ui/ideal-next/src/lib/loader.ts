import { data } from "react-router"
import { OdoApiError } from "@/odo/odo-api"

/** An API 404 as the page's 404, which RouteError explains. */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise
  } catch (e) {
    if (e instanceof OdoApiError && e.status === 404) throw data(e.serverMessage ?? "Not found", { status: 404 })
    throw e
  }
}

/** A numeric id route param; anything else is a 404. */
export function requireIdParam(value: string | undefined): number {
  const id = Number(value)
  if (!value || !/^\d+$/.test(value) || !Number.isSafeInteger(id) || id <= 0) throw data("Invalid id", { status: 404 })
  return id
}
