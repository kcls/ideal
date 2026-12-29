import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { OdoAuthError } from "./odo-auth"
import type { session as SessionType } from "./session"

// A stand-in for odo-auth: a session whose token carries `orgUnit`, and units it doesn't know.
const fake = vi.hoisted(() => ({
  orgUnit: null as string | null,
  unknown: new Set<string>(),
  saml: [] as string[],
  calls: [] as string[],
}))

vi.mock(import("./odo-auth"), async (original) => {
  const { OdoAuthError } = await original()
  const refuse = (orgUnit: string | undefined) => {
    if (orgUnit && fake.unknown.has(orgUnit)) throw new OdoAuthError(404, { code: "NOT_FOUND" })
  }
  return {
    OdoAuthError,
    odoAuth: {
      ...(await original()).odoAuth,
      onSessionEnded: () => () => {},
      orgUnit: () => fake.orgUnit,
      async restore() {
        fake.calls.push("restore")
        return user
      },
      async login(_username: string, password: string, orgUnit?: string) {
        fake.calls.push(`login ${orgUnit ?? "-"}`)
        if (password !== "pw") throw new OdoAuthError(401)
        refuse(orgUnit)
        fake.orgUnit = orgUnit ?? null
        return user
      },
      async switchOrgUnit(orgUnit: string) {
        fake.calls.push(`switch ${orgUnit}`)
        if (orgUnit === "unreachable") throw new OdoAuthError(0)
        refuse(orgUnit)
        fake.orgUnit = orgUnit
      },
      async samlWorkingLocations() {
        fake.calls.push("saml")
        return fake.saml
      },
    },
  }
})

const user = { email: "staff@example.org", displayName: null }
const KEY = "odo:working-location"
let stored: Map<string, string>
let session: typeof SessionType

const remember = (uuid: string) => stored.set(KEY, JSON.stringify(uuid))
const remembered = () => (stored.has(KEY) ? JSON.parse(stored.get(KEY)!) : null)

beforeEach(async () => {
  fake.orgUnit = null
  fake.unknown = new Set()
  fake.saml = []
  fake.calls = []
  stored = new Map()
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => stored.set(k, v),
      removeItem: (k: string) => stored.delete(k),
    },
  })
  // session.ts keeps the session in module state, so each test imports a fresh copy.
  vi.resetModules()
  ;({ session } = await import("./session"))
})

afterEach(() => vi.unstubAllGlobals())

describe("a restored session without a working location", () => {
  it("goes to the one this device remembers", async () => {
    remember("unit-1")
    fake.saml = ["unit-3"]
    await session.init()
    expect(session.workingLocation()).toBe("unit-1")
    expect(fake.calls).toEqual(["restore", "switch unit-1"])
  })

  it("else to the first the user's SAML sign-ins recorded", async () => {
    fake.saml = ["unit-3", "unit-4"]
    await session.init()
    expect(session.workingLocation()).toBe("unit-3")
  })

  it("forgets a remembered unit odo-auth no longer knows, and falls back to SAML", async () => {
    remember("gone")
    fake.unknown.add("gone")
    fake.saml = ["unit-3"]
    await session.init()
    expect(remembered()).toBeNull()
    expect(session.workingLocation()).toBe("unit-3")
  })

  it("keeps a remembered unit when switching fails for another reason", async () => {
    remember("unreachable")
    fake.saml = ["unit-3"]
    await session.init()
    expect(remembered()).toBe("unreachable")
    expect(session.workingLocation()).toBeNull()
    expect(fake.calls).toEqual(["restore", "switch unreachable"])
  })

  it("is left alone when its token already has one", async () => {
    remember("unit-1")
    fake.orgUnit = "unit-2"
    await session.init()
    expect(session.workingLocation()).toBe("unit-2")
    expect(fake.calls).toEqual(["restore"])
  })
})

describe("signing in with a password", () => {
  it("signs in at the remembered location", async () => {
    remember("unit-1")
    await session.login("staff", "pw")
    expect(fake.calls).toEqual(["login unit-1"])
    expect(session.workingLocation()).toBe("unit-1")
  })

  it("signs in again without a remembered unit odo-auth no longer knows", async () => {
    remember("gone")
    fake.unknown.add("gone")
    fake.saml = ["unit-3"]
    await session.login("staff", "pw")
    expect(fake.calls).toEqual(["login gone", "login -", "saml", "switch unit-3"])
    expect(remembered()).toBeNull()
    expect(session.workingLocation()).toBe("unit-3")
  })

  it("passes a refusal on, and keeps the remembered location", async () => {
    remember("unit-1")
    await expect(session.login("staff", "wrong")).rejects.toMatchObject({ status: 401 })
    expect(remembered()).toBe("unit-1")
    expect(session.isAuthenticated()).toBe(false)
  })
})

describe("setWorkingLocation", () => {
  beforeEach(() => session.login("staff", "pw"))

  it("moves the session and remembers the choice", async () => {
    await session.setWorkingLocation("unit-2")
    expect(session.workingLocation()).toBe("unit-2")
    expect(remembered()).toBe("unit-2")
  })

  it("changes nothing when odo-auth refuses", async () => {
    await session.setWorkingLocation("unit-2")
    fake.unknown.add("gone")
    await expect(session.setWorkingLocation("gone")).rejects.toBeInstanceOf(OdoAuthError)
    expect(session.workingLocation()).toBe("unit-2")
    expect(remembered()).toBe("unit-2")
  })
})
