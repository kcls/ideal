/// <reference types="node" />
import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

/*
 * Each theme's contrast, measured from the stylesheet itself, so a colour
 * change that breaks it fails here. All three keep the edges of controls,
 * the focus ring and the stage dots at least 3:1 (WCAG 1.4.11, TODO Q52).
 * Warm and dark keep their text at least 4.5:1 (AA) on the page and on
 * cards; high contrast keeps it at least 7:1 (AAA) on every surface it
 * sits on (TODO Q51).
 */

// Read from disk: Vitest hands CSS imports over empty, even with ?raw.
const css = readFileSync(new URL("../index.css", import.meta.url), "utf8")

/** The hex custom properties of one top-level rule. */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`)
  if (start < 0) throw new Error(`no ${selector} rule in index.css`)
  const body = css.slice(start, css.indexOf("\n}", start))
  return Object.fromEntries(
    [...body.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6});/gi)].map((m) => [
      m[1],
      m[2],
    ])
  )
}

const channels = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((c) => {
    const s = c / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** WCAG's contrast ratio. */
function ratio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** `fg` at `alpha` over `bg`, as Tailwind's `bg-x/10` paints it. */
function over(fg: string, bg: string, alpha: number): string {
  const under = channels(bg)
  return (
    "#" +
    channels(fg)
      .map((c, i) =>
        Math.round(c * alpha + under[i] * (1 - alpha))
          .toString(16)
          .padStart(2, "0")
      )
      .join("")
  )
}

/** A theme's colours: :root, with its own rule's on top. */
function palette(selector: string) {
  const theme = {
    ...tokens(":root"),
    ...(selector === ":root" ? {} : tokens(selector)),
  }
  const color = (name: string) => {
    const value = theme[name]
    if (!value) throw new Error(`--${name} isn't a hex colour`)
    return value
  }
  const surfaces: Record<string, string> = {
    background: color("background"),
    card: color("card"),
    muted: color("muted"),
    secondary: color("secondary"),
    accent: color("accent"),
    "primary/10": over(color("primary"), color("card"), 0.1),
    "destructive/10": over(color("destructive"), color("card"), 0.1),
  }
  return { color, surfaces }
}

const TEXT = [
  "foreground",
  "body",
  "muted-foreground",
  "link",
  "primary",
  "destructive",
  "warning",
  "success",
  "accent-foreground",
  "stage-new-fg",
  "stage-review-fg",
  "stage-planned-fg",
  "stage-progress-fg",
  "stage-done-fg",
]

const PAIRS = [
  ["primary-foreground", "primary"],
  ["panel-foreground", "panel"],
  ["card-foreground", "card"],
  ["popover-foreground", "popover"],
  ["secondary-foreground", "secondary"],
]

const EDGES = [
  "input",
  "ring",
  "primary",
  "destructive",
  "stage-new",
  "stage-review",
  "stage-planned",
  "stage-progress",
  "stage-done",
]

const THEMES = [
  {
    name: "warm",
    selector: ":root",
    text: 4.5,
    textOn: ["background", "card"],
    edges: EDGES,
    wash: 0.1,
  },
  {
    name: "dark",
    selector: ".dark",
    text: 4.5,
    textOn: ["background", "card"],
    edges: EDGES,
    wash: 0.2,
  },
  {
    name: "high contrast",
    selector: ".contrast",
    text: 7,
    textOn: [
      "background",
      "card",
      "muted",
      "secondary",
      "accent",
      "primary/10",
      "destructive/10",
    ],
    // Cards' borders too: in this theme they mark every region.
    edges: ["border", ...EDGES],
    wash: 0.1,
  },
]

describe.each(THEMES)("the $name theme", (t) => {
  const { color, surfaces } = palette(t.selector)

  it.each(TEXT)(`--%s is at least ${t.text}:1 as text`, (name) => {
    for (const surface of t.textOn)
      expect(
        ratio(color(name), surfaces[surface]),
        `on ${surface}`
      ).toBeGreaterThanOrEqual(t.text)
  })

  it.each(PAIRS)(`--%s is at least ${t.text}:1 on --%s`, (fg, bg) => {
    expect(ratio(color(fg), color(bg))).toBeGreaterThanOrEqual(t.text)
  })

  // Destructive buttons, badges and menu items put its text on a wash of
  // itself, at most this strong (ui/button.tsx, ui/badge.tsx,
  // ui/dropdown-menu.tsx); only a badge that is a link goes further, on
  // hover, and IdeaL has none.
  it(`--destructive is at least ${t.text}:1 on its own ${t.wash * 100}% wash`, () => {
    const wash = over(color("destructive"), color("card"), t.wash)
    expect(ratio(color("destructive"), wash)).toBeGreaterThanOrEqual(t.text)
  })

  it.each(t.edges)("--%s is at least 3:1 against the page", (name) => {
    for (const surface of ["background", "card", "muted"])
      expect(
        ratio(color(name), surfaces[surface]),
        `on ${surface}`
      ).toBeGreaterThanOrEqual(3)
  })
})

it("draws focus as a solid outline in every theme", () => {
  expect(css).toMatch(/\n:focus-visible \{\s*outline: 2px solid var\(--ring\);/)
})
