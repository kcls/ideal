import { describe, expect, it } from "vitest"

// Every source file in src/odo, as text.
const sources = import.meta.glob<string>("./**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true })

/**
 * Apps never edit src/odo, so it may import only itself, packages, and what every app
 * has from shadcn: its components and utilities. scripts/sync-odo-core.sh checks an
 * app has those.
 */
const SHARED = [/^@\/odo\//, /^@\/components\/ui\/[\w-]+$/, /^@\/lib\/utils$/]

function imports(text: string): string[] {
  return [...text.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)"([^"]+)"/g)].map((m) => m[1])
}

describe("src/odo", () => {
  it("finds its own files", () => {
    expect(Object.keys(sources)).toContain("./session.ts")
  })

  it("imports nothing an app owns", () => {
    const appOwned = Object.entries(sources).flatMap(([file, text]) =>
      imports(text)
        .filter((spec) => spec.startsWith("../") || (spec.startsWith("@/") && !SHARED.some((re) => re.test(spec))))
        .map((spec) => `${file} imports ${spec}`),
    )
    expect(appOwned).toEqual([])
  })
})
