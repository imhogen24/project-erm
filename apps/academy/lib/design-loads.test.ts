import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { describe, expect, it } from "vitest"

import "@/lib/tools"
import { sampleConstrReqs } from "@/scripts/db/seed-layout"

import {
  designLoadOf,
  isRequirementComplete,
  loadProblems,
  requirementAndLoadValues,
} from "./design-loads"
import { tableOf } from "./gate"
import { CONSTR_REQS } from "./tool-id"

const sample = withGivenIds(CONSTR_REQS, undefined, sampleConstrReqs)

const loadsShown = (payload: JsonObject) =>
  tableOf(requirementAndLoadValues(payload, {}), "loads").map(
    ({ designLoad }) => designLoad
  )

describe("the design loads", () => {
  it("are those of the sheet", () => {
    expect(loadsShown(sample)).toEqual([
      "405",
      "318.3",
      "79.575",
      "42",
      "43.7",
      "1160",
    ])
  })

  it("are - while a number is missing or cannot be right", () => {
    expect(
      loadsShown({
        loads: [
          { nominal: 10 },
          { factor: 2 },
          { nominal: 0, factor: 2 },
          { nominal: 10, factor: 0.8 },
          { nominal: 31.83, factor: 2 },
        ],
      })
    ).toEqual(["-", "-", "-", "-", "63.66"])
  })

  it("keep nothing of what multiplying decimals leaves behind", () => {
    expect(designLoadOf({ nominal: 1.1, factor: 1.1 })).toBe(1.21)
  })
})

describe("the totals", () => {
  it("are those of the sheet", () => {
    expect(requirementAndLoadValues(sample, {})).toMatchObject({
      requirementCount: "15",
      fixedCount: "13",
      strongCount: "2",
      wishCount: "0",
      gapCount: "0",
      loadsVerified: "6 of 6",
    })
  })

  it("count a load only once it is verified and has a design load", () => {
    const [first, ...others] = tableOf(sample, "loads")

    const verified = (load: JsonObject) =>
      requirementAndLoadValues({ loads: [load, ...others] }, {}).loadsVerified

    expect(verified({ ...first, status: "Pending" })).toBe("5 of 6")
    expect(verified({ ...first, factor: 0.8 })).toBe("5 of 6")
  })
})

describe("the winning concept", () => {
  it("is what the server read, and no line at all without it", () => {
    expect(
      requirementAndLoadValues({}, { winner: "C1 Peeler" }).winningConcept
    ).toBe("C1 Peeler")
    expect(requirementAndLoadValues({}, {})).not.toHaveProperty(
      "winningConcept"
    )
  })
})

describe("a requirement", () => {
  const [whole] = tableOf(sample, "requirements")

  it("is complete once every cell is filled in", () => {
    expect(isRequirementComplete(whole!)).toBe(true)
  })

  it.each([
    "group",
    "statement",
    "links",
    "propertyClass",
    "tolerance",
    "priority",
    "method",
  ])("is not with %s empty or on TBD", (column) => {
    expect(isRequirementComplete({ ...whole, [column]: "" })).toBe(false)
    expect(isRequirementComplete({ ...whole, [column]: "TBD" })).toBe(false)
  })
})

describe("what is wrong with a load", () => {
  it("is a factor below 1 or a load that is not above 0", () => {
    expect(loadProblems(sample)).toEqual([])
    expect(
      loadProblems({ loads: [{ nominal: 0, factor: 0.8 }, { factor: 1 }] })
    ).toEqual([
      {
        field: "loads",
        row: 0,
        column: "nominal",
        message: "Enter a number above 0.",
      },
      { field: "loads", row: 0, column: "factor", message: "Enter 1 or more." },
    ])
  })
})
