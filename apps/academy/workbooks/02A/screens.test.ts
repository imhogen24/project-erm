import type { JsonObject } from "@imhogen/engine/db/schema"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { startingFixedRows } from "@imhogen/engine/fields/fixed-rows"
import { validateRecord } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import {
  sampleBrief,
  sampleCycles,
  sampleLifePhases,
  samplePlan,
} from "@/scripts/db/seed-brief"

import { activityColumns, lifePhases, operatorColumns } from "./fixed-rows"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  LIFE_PHASE_ANALYSIS,
  PLAN_AND_STRATEGY,
} from "@/lib/tool-id"

const rowsOf = z.array(z.record(z.string(), z.json()))

// The payload with one cell of a table changed.
const withCell = (
  payload: JsonObject,
  table: string,
  row: number,
  cell: JsonObject
): JsonObject => ({
  ...payload,
  [table]: rowsOf
    .parse(payload[table])
    .map((each, index) => (index === row ? { ...each, ...cell } : each)),
})

const problems = (toolId: string, payload: JsonObject, forSubmit = false) => {
  const checked = validateRecord(toolId, payload, { forSubmit })

  return checked.ok ? [] : checked.errors
}

const samples: [string, JsonObject][] = [
  [DESIGN_BRIEF, sampleBrief],
  [LIFE_PHASE_ANALYSIS, sampleLifePhases],
  [PLAN_AND_STRATEGY, samplePlan],
  [CYCLE_PLAN, sampleCycles],
]

describe("the four screens", () => {
  it.each(samples)("%s takes the sheet's sample as complete", (id, sample) => {
    expect(problems(id, sample, true)).toEqual([])
  })

  it.each(samples)("%s needs every typed cell", (id, sample) => {
    const fields = getTool(id)!.fields

    for (const field of fields) {
      if (field.type === "drawing" || field.systemFilled) {
        continue
      }

      if (field.type !== "table") {
        expect(
          problems(id, { ...sample, [field.key]: "" }, true)
        ).toContainEqual(expect.objectContaining({ field: field.key }))
        continue
      }

      const typed = field.columns.filter(
        ({ key, systemFilled }) => !systemFilled && !field.fixedRows![0]![key]
      )

      expect(typed.length).toBeGreaterThan(2)

      for (const { key } of typed) {
        const row = { ...rowsOf.parse(sample[field.key])[0]!, [key]: "" }
        const rows = rowsOf.parse(sample[field.key]).with(0, row)

        expect(problems(id, { ...sample, [field.key]: rows }, true)).toEqual([
          expect.objectContaining({ field: field.key, row: 0, column: key }),
        ])
      }
    }
  })

  it.each(samples)(
    "%s takes no added row and no changed name",
    (id, sample) => {
      for (const field of getTool(id)!.fields) {
        if (field.type === "table") {
          const rows = rowsOf.parse(sample[field.key])

          expect(
            problems(id, { ...sample, [field.key]: [...rows, rows[0]!] })
          ).not.toEqual([])
          expect(
            problems(
              id,
              withCell(sample, field.key, 0, {
                [field.columns[0]!.key]: "Other",
              })
            )
          ).not.toEqual([])
        }
      }
    }
  )
})

describe("Mapped? and Complete?", () => {
  const shown = (payload: JsonObject) => {
    const cells = computedCells(getTool(LIFE_PHASE_ANALYSIS)!.fields, payload)

    return {
      mapped: rowsOf.parse(cells.activities).map(({ mapped }) => mapped),
      complete: rowsOf.parse(cells.operators).map(({ complete }) => complete),
    }
  }

  const yes = lifePhases.map(() => "Yes")

  it("are Yes in every row of the sheet's sample", () => {
    expect(shown(sampleLifePhases)).toEqual({ mapped: yes, complete: yes })
  })

  it("are No in a row with any one typed cell empty, and only there", () => {
    const storage = yes.with(8, "No")

    for (const { key } of activityColumns) {
      expect(
        shown(withCell(sampleLifePhases, "activities", 8, { [key]: "" }))
      ).toEqual({ mapped: storage, complete: yes })
    }

    for (const { key } of operatorColumns) {
      expect(
        shown(withCell(sampleLifePhases, "operators", 8, { [key]: "  " }))
      ).toEqual({ mapped: yes, complete: storage })
    }
  })

  it("are never written by a person", () => {
    expect(
      problems(
        LIFE_PHASE_ANALYSIS,
        withCell(sampleLifePhases, "activities", 0, { mapped: "Yes" })
      )
    ).toHaveLength(1)
  })
})

const cells = (changes: JsonObject[]) => changes

describe("the planning steps", () => {
  const withStep = (row: number, cell: JsonObject) =>
    problems(PLAN_AND_STRATEGY, withCell(samplePlan, "steps", row, cell))

  it("fix the owner and the status of P2.8, and every approver", () => {
    for (const cell of cells([
      { status: "Done" },
      { owner: "PL" },
      { approver: "PL" },
      { status: "" },
    ])) {
      expect(withStep(7, cell)).toMatchObject([
        { row: 7, message: "A fixed row cannot be changed" },
      ])
    }
  })

  it("take no approval from a student, and no supervisor as an owner", () => {
    for (const cell of cells([
      { status: "Approved" },
      { status: "On approval" },
      { owner: "SUP" },
      { owner: "PL, SUP" },
    ])) {
      expect(withStep(0, cell)).toMatchObject([
        { field: "steps", row: 0, column: Object.keys(cell)[0] },
      ])
    }

    expect(withStep(0, { owner: "PL, TE", status: "In Progress" })).toEqual([])
  })

  it("start on Not Started, and P2.8 on On approval", () => {
    const [steps] = getTool(PLAN_AND_STRATEGY)!.fields

    expect(
      steps?.type === "table" &&
        startingFixedRows(steps).map(({ status }) => status)
    ).toEqual([
      ...Array.from({ length: 7 }, () => "Not Started"),
      "On approval",
    ])
  })
})
