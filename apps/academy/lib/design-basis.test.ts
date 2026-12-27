import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import "@/lib/tools"

import { DESIGN_BASIS } from "@/lib/tool-id"
import { sampleDesignBasis } from "@/scripts/db/seed-design-basis"

import {
  basisValue,
  designBasisProblems,
  designBasisTotals,
  drySolids,
  drySolidsIn,
} from "./design-basis"

const rowsOf = z.array(z.record(z.string(), z.json()))

// The sample with the IDs its first save gives.
const sample = withGivenIds(DESIGN_BASIS, undefined, sampleDesignBasis)

// The sample with one row changed, found by its ID.
const withRow = (
  table: string,
  id: string,
  change: JsonObject
): JsonObject => ({
  ...sample,
  [table]: rowsOf
    .parse(sample[table])
    .map((row) => (row.id === id ? { ...row, ...change } : row)),
})

const basis = (id: string, value: number | null) =>
  withRow("designBasis", id, { value })

const FULL = {
  parametersLocked: "8 of 8",
  drySolidsIn: "320 kg/hr",
  unitCount: "5",
  customCount: "2",
  taggedCount: "5 of 5",
}

describe("the dry solids in", () => {
  it.each([
    [1000, 68, "320 kg/hr"],
    [1000, 70, "300 kg/hr"],
    [1000, null, "-"],
    // No number is worked out of one that is refused.
    [1000, 100, "-"],
    [0, 68, "-"],
    [10000, 0, "10,000 kg/hr"],
    // Three decimals at most.
    [1000, 66.66666, "333.333 kg/hr"],
  ])("of %s kg/hr at %s%% are %s", (feed, moisture, text) => {
    const payload = {
      designBasis: [{ value: feed }, { value: moisture }],
    }

    expect(designBasisTotals(payload).drySolidsIn).toBe(text)
  })

  it("are rounded to six decimals", () => {
    expect(drySolids(1000, 66.666666666)).toBe(333.333333)
    expect(drySolids(0.1, 30)).toBe(0.07)
    expect(drySolidsIn(sample)).toBe(320)
  })
})

describe("a number of the design basis", () => {
  it("is found by its ID, and is nothing while it is missing or refused", () => {
    expect(basisValue(sample, "PDB-06")).toBe(10)
    expect(basisValue(basis("PDB-04", -5), "PDB-04")).toBe(-5)
    expect(basisValue(basis("PDB-05", 25), "PDB-05")).toBeUndefined()
    expect(basisValue(undefined, "PDB-01")).toBeUndefined()
  })
})

describe("the counts", () => {
  it.each<[string, JsonObject, Partial<typeof FULL>]>([
    ["the sample", sample, {}],
    [
      "OPB-02 on Pending",
      withRow("otherParameters", "OPB-02", { lock: "Pending" }),
      { parametersLocked: "7 of 8" },
    ],
    [
      "PDB-02 locked without a value",
      basis("PDB-02", null),
      { parametersLocked: "7 of 8", drySolidsIn: "-" },
    ],
    [
      "PDB-03 locked with a value out of its range",
      basis("PDB-03", 100),
      { parametersLocked: "7 of 8" },
    ],
    [
      "UOP-04 tagged No",
      withRow("unitOperations", "UOP-04", { tagged: "No" }),
      { taggedCount: "4 of 5" },
    ],
    [
      "UOP-02, a custom machine, without its buffer",
      withRow("unitOperations", "UOP-02", { buffer: " " }),
      { unitCount: "4", customCount: "1", taggedCount: "4 of 5" },
    ],
    [
      "UOP-01 with no pressure above 0",
      withRow("unitOperations", "UOP-01", { pressure: 0 }),
      { unitCount: "4", taggedCount: "4 of 5" },
    ],
    [
      "a parameter without its note, which may stay empty",
      withRow("designBasis", "PDB-01", { note: "" }),
      {},
    ],
  ])("of %s", (_, payload, differs) => {
    expect(designBasisTotals(payload)).toEqual({ ...FULL, ...differs })
  })

  it("know the six fixed rows before anything is saved", () => {
    expect(designBasisTotals({})).toEqual({
      parametersLocked: "0 of 6",
      drySolidsIn: "-",
      unitCount: "0",
      customCount: "0",
      taggedCount: "0 of 0",
    })
  })
})

describe("a number out of its range", () => {
  const ABOVE_ZERO = "Enter a number above 0."
  const PERCENTAGE = "Enter 0 or more, and less than 100."
  const HOURS = "Enter a number above 0, up to 24."

  it.each([
    ["PDB-01", 0, 0, ABOVE_ZERO],
    ["PDB-01", 0, -1, ABOVE_ZERO],
    ["PDB-02", 1, 100, PERCENTAGE],
    ["PDB-02", 1, -0.1, PERCENTAGE],
    ["PDB-03", 2, 100, PERCENTAGE],
    ["PDB-05", 4, 0, HOURS],
    ["PDB-05", 4, 24.5, HOURS],
    ["PDB-06", 5, 100, PERCENTAGE],
  ])("%s, row %i, does not take %s", (id, row, value, message) => {
    expect(designBasisProblems(basis(id, value))).toEqual([
      { field: "designBasis", row, column: "value", message },
    ])
  })

  it.each([
    ["PDB-01", 0.5],
    ["PDB-02", 0],
    ["PDB-02", 99.9],
    ["PDB-04", -5],
    ["PDB-04", 140],
    ["PDB-05", 24],
    ["PDB-06", 0],
    // An empty cell is missing, not out of its range.
    ["PDB-01", null],
  ])("%s takes %s", (id, value) => {
    expect(designBasisProblems(basis(id, value))).toEqual([])
  })

  it("is refused for the pressure of a unit, whose temperature may be any number", () => {
    expect(
      designBasisProblems(
        withRow("unitOperations", "UOP-04", { pressure: 0, temperature: -20 })
      )
    ).toEqual([
      {
        field: "unitOperations",
        row: 3,
        column: "pressure",
        message: ABOVE_ZERO,
      },
    ])
  })
})
