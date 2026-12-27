import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import "@/lib/tools"

import { liveValues, problemsIn } from "@/lib/live-values"
import { startingLimits, type LimitsNow } from "@/lib/project-limits"
import { PROCESS_SEQUENCE } from "@/lib/tool-id"
import { sampleSequence } from "@/scripts/db/seed-process"
import { stepColumns } from "@/workbooks/03A/columns"
import { stepsMapped } from "@/workbooks/03A/gate"

import { figuresOf, stepsOf } from "./process-steps"

const rowsOf = z.array(z.record(z.string(), z.json()))

const sample = withGivenIds(PROCESS_SEQUENCE, undefined, sampleSequence)

const rows = rowsOf.parse(sample.steps)

const withCell = (row: number, cell: JsonObject): JsonObject => ({
  steps: rows.with(row, { ...rows[row], ...cell }),
})

const limitsWith = (changed: Partial<LimitsNow>): LimitsNow => ({
  ...startingLimits,
  ...changed,
})

const shown = (payload: JsonObject, limits = startingLimits) =>
  liveValues(PROCESS_SEQUENCE, payload, { limits, records: {} })

const check = (payload?: JsonObject, limits = startingLimits) =>
  stepsMapped.run({ records: { [PROCESS_SEQUENCE]: payload }, limits })

const timed = (cycle: number, wait: number, count = 8): JsonObject => ({
  steps: rows.slice(0, count).map((row) => ({
    ...row,
    cycle,
    wait,
    valueClass: "VA",
  })),
})

describe("the figures of the steps", () => {
  it("are those of the sheet with its twelve steps", () => {
    expect(shown(sample)).toEqual({
      totalSteps: "12",
      vaSteps: "4",
      bnvaSteps: "3",
      nvaSteps: "5",
      nvaShare: "41.7%",
      vaCycle: "79",
      totalCycle: "144.5",
      totalWait: "127",
      leadTime: "271.5",
      pce: "29.1%",
      targetPce: "35%",
      pceAgainstTarget: "Below target, improve in P2",
    })
  })

  it.each<[string, JsonObject, JsonObject]>([
    [
      "STP-06 takes 7 and waits 3",
      withCell(5, { cycle: 7, wait: 3 }),
      { totalSteps: "12", leadTime: "241.5", pce: "32.7%" },
    ],
    [
      "the class of STP-06 is emptied",
      withCell(5, { valueClass: "" }),
      { totalSteps: "11", leadTime: "231.5", pce: "34.1%" },
    ],
    [
      "no step is finished",
      { steps: rows.map(({ id }) => ({ id: id! })) },
      {
        totalSteps: "0",
        leadTime: "0",
        nvaShare: "-",
        pce: "-",
        pceAgainstTarget: "-",
      },
    ],
    [
      "every time is 0",
      { steps: rows.map((row) => ({ ...row, cycle: 0, wait: 0 })) },
      {
        totalSteps: "12",
        nvaShare: "41.7%",
        pce: "-",
        pceAgainstTarget: "-",
      },
    ],
  ])("follow when %s", (_, payload, expected) => {
    expect(shown(payload)).toMatchObject(expected)
  })

  it("add decimals up without what is left behind, with two at most", () => {
    expect(shown(timed(0.1, 0.2, 3))).toMatchObject({
      totalCycle: "0.3",
      totalWait: "0.6",
      leadTime: "0.9",
    })
    expect(shown(timed(1.111, 0, 1))).toMatchObject({ totalCycle: "1.11" })
  })

  it("leave a step out while any required cell is empty or wrong", () => {
    for (const { key, required } of stepColumns) {
      if (required) {
        expect(stepsOf(withCell(0, { [key]: "" })), key).toHaveLength(11)
      }
    }

    const wrong: JsonObject[] = [
      { cycle: -1 },
      { wait: -0.5 },
      { cycle: "8" },
      { stepType: "Rest" },
      { valueClass: "VA - Value Added" },
      { stage: "  " },
    ]

    for (const cell of wrong) {
      expect(stepsOf(withCell(0, cell)), JSON.stringify(cell)).toHaveLength(11)
    }

    expect(stepsOf(withCell(0, { cycle: 0, wait: 0 }))).toHaveLength(12)
  })

  it("do not depend on the order of the steps", () => {
    expect(shown({ steps: rows.toReversed() })).toEqual(shown(sample))
  })
})

describe("PCE against the target", () => {
  it.each([
    [29.0976, "29.1%", "Below target, improve in P2"],
    [35, "35.0%", "On target"],
    [34.96, "35.0%", "Below target, improve in P2"],
    [35.0000001, "35.0%", "On target"],
    [34.9999999, "35.0%", "On target"],
  ])("%d reads %s: %s", (cycle, pce, pceAgainstTarget) => {
    expect(shown(timed(cycle, 100 - cycle))).toMatchObject({
      pce,
      pceAgainstTarget,
    })
  })

  it("follows the limit of the project", () => {
    expect(shown(sample, limitsWith({ target_pce: 29 }))).toMatchObject({
      targetPce: "29%",
      pceAgainstTarget: "On target",
    })
  })
})

describe("CHK-03, the steps", () => {
  it("passes with the sample, and says that the PCE is low", () => {
    expect(check(sample)).toEqual({
      found: "12 steps, PCE 29.1%",
      note: "PCE is below the target of 35%. Improve it in P2.",
    })
    expect(check(sample, limitsWith({ target_pce: 29 }))).toEqual({
      found: "12 steps, PCE 29.1%",
    })
  })

  it("passes on just enough steps, and fails with fewer", () => {
    expect(check({ steps: rows.slice(0, 8) }).problem).toBeUndefined()
    expect(check({ steps: rows.slice(0, 6) })).toMatchObject({
      problem: "Only 6 of 8 steps are complete.",
    })
    expect(check(sample, limitsWith({ min_process_steps: 13 }))).toEqual({
      found: "12 steps, PCE 29.1%",
      problem: "Only 12 of 13 steps are complete.",
    })
    expect(check()).toEqual({
      found: "0 steps, PCE -",
      problem: "Only 0 of 8 steps are complete.",
    })
  })

  it("fails while no step has a time", () => {
    expect(check(timed(0, 0))).toEqual({
      found: "8 steps, PCE -",
      problem: "No step has a time yet.",
    })
  })

  it("passes with no value added at all, a PCE of 0", () => {
    const waste = rows.map((row) => ({ ...row, valueClass: "NVA" }))

    expect(check({ steps: waste })).toMatchObject({
      found: "12 steps, PCE 0.0%",
      note: expect.any(String),
    })
    expect(figuresOf(stepsOf({ steps: waste })).nvaShare).toBe(100)
  })
})

describe("what is wrong with the steps", () => {
  const wrong = (payload: JsonObject, limits = startingLimits) =>
    problemsIn(PROCESS_SEQUENCE, payload, { limits, records: {} })

  it("is a time below 0, under its cell", () => {
    const message = "Enter 0 or more minutes."

    expect(wrong(sample)).toEqual([])
    expect(wrong(withCell(5, { cycle: -1, wait: -0.1 }))).toEqual([
      { field: "steps", row: 5, column: "cycle", message },
      { field: "steps", row: 5, column: "wait", message },
    ])
  })

  it("is fewer rows than the limit", () => {
    expect(wrong({ steps: rows.slice(0, 8) })).toEqual([])
    expect(wrong({ steps: rows.slice(0, 7) })).toEqual([
      { field: "steps", message: "Add at least 8 steps." },
    ])
    expect(wrong(sample, limitsWith({ min_process_steps: 13 }))).toEqual([
      { field: "steps", message: "Add at least 13 steps." },
    ])
  })
})
