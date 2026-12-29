import { beforeEach, describe, expect, it, vi } from "vitest"
import type { MiddlewareFunction } from "react-router"
import type * as Permissions from "./permissions"

// A stand-in for odo-auth: the perms the user holds, as "perm @ unit" (root for none).
const fake = vi.hoisted(() => ({
  signedIn: true,
  generation: 1,
  workingLocation: null as string | null,
  held: new Set<string>(),
  asked: [] as string[],
  failing: false,
  gate: null as Promise<void> | null,
}))

vi.mock(import("./odo-auth"), async (original) => {
  const { OdoAuthError, odoAuth } = await original()
  return {
    OdoAuthError,
    odoAuth: {
      ...odoAuth,
      sessionGeneration: () => fake.generation,
      async userHasPerm(perm: string, orgUnit: string | null) {
        const key = `${perm} @ ${orgUnit ?? "root"}`
        fake.asked.push(key)
        if (fake.gate) await fake.gate
        if (fake.failing) throw new OdoAuthError(503)
        return fake.held.has(key)
      },
    },
  }
})

vi.mock(import("./session"), async (original) => {
  const { session } = await original()
  return {
    session: { ...session, isAuthenticated: () => fake.signedIn, workingLocation: () => fake.workingLocation },
    useWorkingLocation: () => fake.workingLocation,
  }
})

let permissions: typeof Permissions

beforeEach(async () => {
  fake.signedIn = true
  fake.generation = 1
  fake.workingLocation = null
  fake.held = new Set()
  fake.asked = []
  fake.failing = false
  fake.gate = null
  // permissions.ts keeps its answers in module state, so each test imports a fresh copy.
  vi.resetModules()
  permissions = await import("./permissions")
})

/** Runs a route middleware the way the router would, as far as requirePerm cares. */
const run = (middleware: MiddlewareFunction) => (middleware as unknown as () => Promise<void>)()

describe("hasPerm", () => {
  it("asks at the root, at an org unit, or at the working location", async () => {
    fake.held = new Set(["odo.admin @ root", "acq.order.create @ unit-1"])
    fake.workingLocation = "unit-1"
    expect(await permissions.hasPerm("odo.admin", "root")).toBe(true)
    expect(await permissions.hasPerm("acq.order.create", { orgUnit: "unit-1" })).toBe(true)
    expect(await permissions.hasPerm("acq.order.create", { orgUnit: "unit-2" })).toBe(false)
    expect(await permissions.hasPerm("acq.order.create", "working-location")).toBe(true)
    expect(fake.asked).toEqual(["odo.admin @ root", "acq.order.create @ unit-1", "acq.order.create @ unit-2"])
  })

  it("isn't held at the working location when the session has none, and asks nothing", async () => {
    fake.held = new Set(["acq.order.create @ root"])
    expect(await permissions.hasPerm("acq.order.create", "working-location")).toBe(false)
    expect(fake.asked).toEqual([])
  })

  it("asks once per perm and org unit, even when asked at once", async () => {
    let open = () => {}
    fake.gate = new Promise((resolve) => (open = resolve))
    const both = Promise.all([permissions.hasPerm("x", "root"), permissions.hasPerm("x", "root")])
    open()
    expect(await both).toEqual([false, false])
    expect(await permissions.hasPerm("x", "root")).toBe(false)
    expect(fake.asked).toEqual(["x @ root"])
  })

  it("reports an outage, and doesn't keep it as an answer", async () => {
    fake.failing = true
    await expect(permissions.hasPerm("x", "root")).rejects.toMatchObject({ name: "OdoAuthError", status: 503 })
    fake.failing = false
    fake.held = new Set(["x @ root"])
    expect(await permissions.hasPerm("x", "root")).toBe(true)
    expect(fake.asked).toEqual(["x @ root", "x @ root"])
  })

  it("forgets its answers when a new session starts", async () => {
    expect(await permissions.hasPerm("x", "root")).toBe(false)
    fake.generation = 2
    fake.held = new Set(["x @ root"])
    expect(await permissions.hasPerm("x", "root")).toBe(true)
    expect(fake.asked).toEqual(["x @ root", "x @ root"])
  })

  it("doesn't keep an answer that arrives after the session ended", async () => {
    let open = () => {}
    fake.gate = new Promise((resolve) => (open = resolve))
    fake.held = new Set(["x @ root"])
    const asking = permissions.hasPerm("x", "root")
    fake.generation = 2
    open()
    await asking
    fake.held = new Set()
    fake.gate = null
    expect(await permissions.hasPerm("x", "root")).toBe(false)
    expect(fake.asked).toEqual(["x @ root", "x @ root"])
  })
})

describe("requireAuth", () => {
  const guard = (url: string) => {
    try {
      ;(permissions.requireAuth as unknown as (args: { request: Request }) => void)({ request: new Request(url) })
    } catch (e) {
      return e
    }
    return undefined
  }

  it("lets a signed-in user through", () => {
    expect(guard("https://staff.example/reports")).toBeUndefined()
  })

  it("sends anyone else to sign in, to come back to the page afterwards", () => {
    fake.signedIn = false
    const e = guard("https://staff.example/reports?branch=7#top")
    expect(e).toBeInstanceOf(Response)
    expect((e as Response).headers.get("Location")).toBe("/sign-in?returnTo=%2Freports%3Fbranch%3D7%23top")
  })
})

describe("requirePerm", () => {
  const refusal = (e: unknown) => e as { data: { refusal: Permissions.Refusal }; init: { status: number } }

  it("lets a user holding the perm through", async () => {
    fake.held = new Set(["odo.admin @ root"])
    await expect(run(permissions.requirePerm("odo.admin", "root"))).resolves.toBeUndefined()
  })

  it("refuses with a 403 saying the perm isn't held", async () => {
    const e = await run(permissions.requirePerm("odo.admin", "root")).catch(refusal)
    expect(e).toMatchObject({ data: { refusal: "not-held" }, init: { status: 403 } })
    const atUnit = await run(permissions.requirePerm("odo.admin", { orgUnit: "unit-1" })).catch(refusal)
    expect(atUnit).toMatchObject({ data: { refusal: "not-held" }, init: { status: 403 } })
  })

  it("says when it isn't held at the working location, which can be changed", async () => {
    fake.workingLocation = "unit-1"
    fake.held = new Set(["acq.order.create @ unit-2"])
    const e = await run(permissions.requirePerm("acq.order.create", "working-location")).catch(refusal)
    expect(e).toMatchObject({ data: { refusal: "not-here" }, init: { status: 403 } })
  })

  it("asks for a working location when the session has none, without asking odo-auth", async () => {
    const e = await run(permissions.requirePerm("acq.order.create", "working-location")).catch(refusal)
    expect(e).toMatchObject({ data: { refusal: "no-working-location" }, init: { status: 403 } })
    expect(fake.asked).toEqual([])
  })

  it("passes an outage on as an error, not a refusal", async () => {
    fake.failing = true
    await expect(run(permissions.requirePerm("odo.admin", "root"))).rejects.toMatchObject({ name: "OdoAuthError", status: 503 })
  })
})
