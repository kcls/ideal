import { describe, expect, it } from "vitest"

import {
  EMPTY,
  formField,
  LIMITS,
  problemFields,
  requiredLeft,
  toFields,
  validate,
  type IdeaFormValues,
} from "./idea-form"

const good: IdeaFormValues = {
  ...EMPTY,
  title: "  Lockers by the door  ",
  summary: "Day lockers for patrons.",
  categoryId: 2,
  impact: "5eed0000-0000-4000-a000-000000000202",
}

describe("idea form", () => {
  it("asks for the required fields, in the form's order", () => {
    expect(problemFields(validate(EMPTY))).toEqual([
      "title",
      "category_id",
      "summary",
      "impact_org_unit",
    ])
    expect(validate(good)).toEqual({})
  })

  it("holds text to the API's limits, counting characters", () => {
    expect(validate({ ...good, title: "ab" }).title).toEqual({
      key: "tooShort",
      min: LIMITS.titleMin,
    })
    // 120 emoji are 120 characters, though 240 UTF-16 units.
    expect(validate({ ...good, title: "🦘".repeat(120) }).title).toBeUndefined()
    expect(validate({ ...good, title: "a".repeat(121) }).title).toEqual({
      key: "tooLong",
      max: LIMITS.titleMax,
    })
    expect(
      validate({ ...good, details: "x".repeat(LIMITS.details + 1) }).details
    ).toEqual({ key: "tooLong", max: LIMITS.details })
    expect(validate({ ...good, goalIds: [1, 2, 3, 4, 5] }).goal_ids).toEqual({
      key: "tooManyGoals",
      max: LIMITS.goals,
    })
  })

  it("sends trimmed text and nulls for empty optional fields", () => {
    expect(toFields({ ...good, details: "   " })).toEqual({
      title: "Lockers by the door",
      summary: "Day lockers for patrons.",
      category_id: 2,
      impact_org_unit: "5eed0000-0000-4000-a000-000000000202",
      details: null,
      problem_opportunity: null,
      beneficiary: null,
      goal_ids: [],
    })
  })

  it("knows its own fields among the API's", () => {
    expect(formField("summary")).toBe("summary")
    expect(formField("updated_at")).toBeNull()
    expect(formField(undefined)).toBeNull()
  })
})

describe("requiredLeft", () => {
  it("counts the empty required fields", () => {
    expect(requiredLeft(EMPTY)).toBe(4)
    expect(requiredLeft({ ...EMPTY, title: "  ", summary: "One line" })).toBe(3)
    expect(requiredLeft({ ...EMPTY, title: "Lockers", summary: "One line", categoryId: 1, impact: "u" })).toBe(0)
  })
})
