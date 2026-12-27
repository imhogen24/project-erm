import type { JsonObject } from "@imhogen/engine/db/schema"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { validateRecord } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import {
  sampleEnvRegReqs,
  sampleLifePhaseReqs,
  sampleSpec,
  sampleSystemReqs,
} from "@/scripts/db/seed-spec"
import {
  ENV_REG_REQS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  SYSTEM_REQS,
} from "@/lib/tool-id"

import { liveValues, problemsIn } from "./live-values"
import { isComplete } from "./spec-totals"

const rowsOf = z.array(z.record(z.string(), z.json()))

// The sheet's DS-001.
const FIRST = rowsOf.parse(sampleSpec.specifications)[0]!

const without = (row: JsonObject, key: string): JsonObject =>
  Object.fromEntries(Object.entries(row).filter(([each]) => each !== key))

const withSpec = (cell: JsonObject): JsonObject => ({
  ...sampleSpec,
  specifications: rowsOf
    .parse(sampleSpec.specifications)
    .with(0, { ...FIRST, ...cell }),
})

const errorsOf = (toolId: string, payload: JsonObject) => {
  const checked = validateRecord(toolId, payload, { forSubmit: true })

  return checked.ok ? [] : checked.errors
}

describe("the counts under the tables", () => {
  it.each([
    [LIFE_PHASE_REQS, sampleLifePhaseReqs, ["12", "5", "6", "1", "12"]],
    [SYSTEM_REQS, sampleSystemReqs, ["12", "7", "5", "0", "12"]],
    [ENV_REG_REQS, sampleEnvRegReqs, ["8", "5", "2", "1", "8"]],
  ])("of %s are the sheet's", (toolId, sample, expected) => {
    expect(Object.values(liveValues(toolId, sample)!)).toEqual(expected)
  })

  it("of the sheet's 18 specifications are 10, 7 and 1, with no gap", () => {
    const specifications = rowsOf.parse(sampleSpec.specifications).slice(0, 18)

    expect(liveValues(MASTER_SPEC, { ...sampleSpec, specifications })).toEqual({
      specificationCount: "18",
      fixedCount: "10",
      strongCount: "7",
      wishCount: "1",
      gapCount: "0",
      openConflictCount: "0",
    })
  })

  it("follow a gap, an open conflict and a draft", () => {
    expect(liveValues(MASTER_SPEC, withSpec({ unit: "" }))).toMatchObject({
      gapCount: "1",
    })
    expect(
      liveValues(MASTER_SPEC, { conflicts: [{ status: "Open" }, {}] })
    ).toMatchObject({ openConflictCount: "1" })
    expect(
      liveValues(SYSTEM_REQS, {
        requirements: [{ status: "Draft" }, { status: "Verified" }],
      })
    ).toMatchObject({ requirementCount: "2", verifiedCount: "1" })
  })
})

describe("Complete?", () => {
  // As the table shows it.
  const shown = (cell: JsonObject) => {
    const cells = computedCells(getTool(MASTER_SPEC)!.fields, withSpec(cell))
    const { complete } = rowsOf.parse(cells.specifications)[0]!

    // The check and the count read the same rule.
    expect(isComplete({ ...FIRST, ...cell })).toBe(complete === "Complete")

    return complete
  }

  const none = { target: null, upTo: null, targetText: null }

  it.each<[string, JsonObject, string]>([
    ["DS-001 as in the sheet", {}, "Complete"],
    ["no unit", { unit: "" }, "TBD or gap"],
    ["tbd as the method", { method: "tbd" }, "TBD or gap"],
    ["no F/S/W", { priority: "" }, "TBD or gap"],
    ["no source", { sources: "" }, "TBD or gap"],
    ["no parameter", { parameter: " " }, "TBD or gap"],
    ["no comparison", { comparison: "", ...none }, "TBD or gap"],
    ["no target", { ...none }, "TBD or gap"],
    ["Between with no Up to", { comparison: "Between" }, "TBD or gap"],
    ["Between with both", { comparison: "Between", upTo: 160 }, "Complete"],
    [
      "Is with its words",
      { comparison: "Is", ...none, targetText: "IP55", unit: "rating" },
      "Complete",
    ],
    ["Is with no words", { comparison: "Is", ...none }, "TBD or gap"],
    ["a target of 0", { target: 0 }, "Complete"],
  ])("with %s", (_, cell, expected) => {
    expect(shown(cell)).toBe(expected)
  })

  it.each([
    "TBD",
    "Tbc",
    "tba",
    "To be determined",
    "to be  confirmed",
    "TO BE DECIDED",
    "Scale (TBD)",
    "?",
    " - ",
  ])("does not take %j as an answer", (method) => {
    expect(shown({ method })).toBe("TBD or gap")
  })

  it.each(["TBDs", "Outbday", "Drop-test", "Is it 5?", "Catba"])(
    "takes %j as one",
    (method) => {
      expect(shown({ method })).toBe("Complete")
    }
  )
})

describe("how a target is stored", () => {
  it.each<[string, JsonObject]>([
    ["At least", { target: 150 }],
    ["At most", { target: 10 }],
    ["Exactly", { target: 1350 }],
    ["Between", { target: 40, upTo: 120 }],
    ["Between", { target: -4.5, upTo: 6.5 }],
    ["Is", { targetText: "AISI 304" }],
  ])("%s takes %j", (comparison, cells) => {
    const payload = {
      ...sampleSpec,
      specifications: rowsOf
        .parse(sampleSpec.specifications)
        .with(0, { ...without(FIRST, "target"), comparison, ...cells }),
    }

    expect(errorsOf(MASTER_SPEC, payload)).toEqual([])
    expect(problemsIn(MASTER_SPEC, payload)).toEqual([])
  })

  it("is an option and numbers, never one text", () => {
    const wrong: JsonObject[] = [
      { target: ">=150" },
      { target: "150" },
      { comparison: ">=" },
      { comparison: "Between", upTo: "120" },
    ]

    for (const cell of wrong) {
      expect(errorsOf(MASTER_SPEC, withSpec(cell))).toMatchObject([
        { field: "specifications", row: 0, column: Object.keys(cell).at(-1) },
      ])
    }
  })
})

describe("the wrong answers", () => {
  it.each([
    [40, 40],
    [40, 39.9],
    [-4, -5],
  ])("from %s up to %s is refused", (target, upTo) => {
    expect(
      problemsIn(MASTER_SPEC, withSpec({ comparison: "Between", target, upTo }))
    ).toEqual([
      {
        field: "specifications",
        row: 0,
        column: "upTo",
        message: "The upper value must be above the target value.",
      },
    ])
  })

  it("one ID alone in a conflict is refused, and two are not", () => {
    const conflicts = (specs: string) =>
      problemsIn(MASTER_SPEC, { conflicts: [{ specs }] })

    expect(conflicts("DS-001")).toEqual([
      {
        field: "conflicts",
        row: 0,
        column: "specs",
        message: "Pick at least two.",
      },
    ])
    expect(conflicts("DS-001, LP-002")).toEqual([])
    // Nothing picked is the required cell's to report.
    expect(conflicts("")).toEqual([])
  })

  it.each([
    [LIFE_PHASE_REQS, sampleLifePhaseReqs, "requirements", 12],
    [SYSTEM_REQS, sampleSystemReqs, "requirements", 12],
    [ENV_REG_REQS, sampleEnvRegReqs, "requirements", 8],
    [MASTER_SPEC, sampleSpec, "specifications", 18],
    [MASTER_SPEC, sampleSpec, "conflicts", 3],
  ])("%s needs its rows of %s", (toolId, sample, table, least) => {
    const short = {
      ...sample,
      [table]: rowsOf.parse(sample[table]).slice(0, least - 1),
    }

    expect(errorsOf(toolId, sample)).toEqual([])
    expect(errorsOf(toolId, short)).toEqual([
      { field: table, message: `Add at least ${least} rows.` },
    ])
  })

  it.each([
    [LIFE_PHASE_REQS, sampleLifePhaseReqs],
    [SYSTEM_REQS, sampleSystemReqs],
    [ENV_REG_REQS, sampleEnvRegReqs],
    [MASTER_SPEC, sampleSpec],
  ])("%s needs every typed cell", (toolId, sample) => {
    for (const field of getTool(toolId)!.fields) {
      if (field.type !== "table") {
        continue
      }

      const rows = rowsOf.parse(sample[field.key])

      for (const column of Object.keys(rows[0]!)) {
        const emptied = rows.with(0, without(rows[0]!, column))

        expect(
          errorsOf(toolId, { ...sample, [field.key]: emptied })
        ).toContainEqual(
          expect.objectContaining({ field: field.key, row: 0, column })
        )
      }
    }
  })
})
