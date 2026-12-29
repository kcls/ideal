/// <reference types="node" />
import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { STAGES, TONE_CLASSES, toneOf } from "./stages"

/*
 * The stage colours' contrast in both modes, measured from the stylesheet, so a colour
 * change that breaks it fails here: each dot or fill at least 3:1 (WCAG 1.4.11) and its
 * text at least 4.5:1 (AA), on cards and on the page.
 */

// Read from disk: Vitest hands CSS imports over empty.
const css = readFileSync(new URL("../index.css", import.meta.url), "utf8")

/** The custom properties of one top-level rule, as written. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`)
  if (start < 0) throw new Error(`no ${selector} rule in index.css`)
  const body = css.slice(start, css.indexOf("\n}", start))
  return Object.fromEntries([...body.matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]))
}

const light = block(":root")
const dark = { ...light, ...block(".dark") }

/** A token's oklch(L C h), following var() within the mode. */
function oklch(tokens: Record<string, string>, name: string): [number, number, number] {
  let value = tokens[name]
  for (let ref = /^var\(--([a-z0-9-]+)\)$/.exec(value ?? ""); ref; ref = /^var\(--([a-z0-9-]+)\)$/.exec(value)) value = tokens[ref[1]]
  const m = /^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/.exec(value ?? "")
  if (!m) throw new Error(`--${name} is not an opaque oklch() colour: ${value}`)
  return [Number(m[1]), Number(m[2]), Number(m[3])]
}

/** WCAG relative luminance, through OKLab to linear sRGB (clipped to the gamut). */
function luminance([L, C, h]: [number, number, number]): number {
  const a = C * Math.cos((h * Math.PI) / 180)
  const b = C * Math.sin((h * Math.PI) / 180)
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const clip = (v: number) => Math.min(1, Math.max(0, v))
  const r = clip(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)
  const g = clip(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)
  const bl = clip(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)
  return 0.2126 * r + 0.7152 * g + 0.0722 * bl
}

function ratio(tokens: Record<string, string>, fg: string, bg: string): number {
  const [hi, lo] = [luminance(oklch(tokens, fg)), luminance(oklch(tokens, bg))].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** "bg-stage-done" → "stage-done". */
const token = (cls: string) => cls.replace(/^(bg|text)-/, "")

describe.each([
  ["light", light],
  ["dark", dark],
])("stage colours, %s", (_, tokens) => {
  for (const stage of STAGES) {
    const { fill, text } = TONE_CLASSES[toneOf(stage)]
    for (const surface of ["card", "background"]) {
      it(`${stage}: dot 3:1 and text 4.5:1 on ${surface}`, () => {
        expect(ratio(tokens, token(fill), surface)).toBeGreaterThanOrEqual(3)
        expect(ratio(tokens, token(text), surface)).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
})
