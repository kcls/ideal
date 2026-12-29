import { describe, expect, it } from "vitest"
import { isRouteErrorResponse } from "react-router"
import { OdoApiError } from "@/odo/odo-api"
import { orNotFound, requireIdParam } from "./loader"

async function thrown(p: Promise<unknown>): Promise<unknown> {
  try {
    await p
  } catch (e) {
    return e
  }
  throw new Error("did not throw")
}

describe("requireIdParam", () => {
  it("takes a positive whole number", () => {
    expect(requireIdParam("12")).toBe(12)
  })

  it("makes anything else a 404", () => {
    for (const bad of [undefined, "", "0", "-1", "1.5", "1e3", "abc", "99999999999999999999"]) {
      expect(() => requireIdParam(bad)).toThrow()
    }
  })
})

describe("orNotFound", () => {
  it("turns the API's 404 into the page's", async () => {
    const e = await thrown(orNotFound(Promise.reject(new OdoApiError(404, { message: "No such idea" }))))
    expect(e).toMatchObject({ init: { status: 404 } })
  })

  it("passes other failures on", async () => {
    const e = await thrown(orNotFound(Promise.reject(new OdoApiError(500))))
    expect(e).toBeInstanceOf(OdoApiError)
    expect(isRouteErrorResponse(e)).toBe(false)
  })
})
