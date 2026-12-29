import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { DES_SIMULATION } from "@/lib/tool-id"
import { sampleSimulation } from "@/scripts/db/seed-factory-layout"
import {
  changesEverywhere,
  noteAt,
  rulesOn,
  savedAs,
  withCells,
} from "@/server/ai-check/testing-rules"
import { withStarts } from "@/server/limits/read-limits"

import { BASELINE_NOT_MEASURED, SIMULATION_OFF } from "./ai-check"
import { simulationMatches } from "./gate"

const saved = savedAs(DES_SIMULATION, sampleSimulation)

const row = (id: string, cells: JsonObject) =>
  withCells(saved, "calibration", id, cells)

const on = (values: JsonObject) =>
  rulesOn(DES_SIMULATION, { [DES_SIMULATION]: values })

describe("P6.3 DES Calibration & Sim", () => {
  it("finds the row that is off, with two decimals", () => {
    expect(on(saved).warnings).toEqual([])
    expect(on(row("CAL-03", { simulated: 4.3 })).warnings).toEqual([])
    expect(on(row("CAL-03", { simulated: 4.8 })).warnings).toEqual([
      {
        kind: SIMULATION_OFF,
        place: {
          type: "rowCell",
          field: "calibration",
          rowId: "CAL-03",
          column: "simulated",
        },
        key: "CAL-03",
        sentence: "CAL-03 is 14.29% off. The limit is 5%.",
      },
    ])
  })

  it("warns just over the limit, not at it or under it, as CHK-05 does", () => {
    const at = (simulated: number) => {
      const values = row("CAL-02", { simulated })

      const { problem = "" } = simulationMatches.run({
        records: { [DES_SIMULATION]: values },
        limits: withStarts({}),
      })

      const said = on(values).said(SIMULATION_OFF)

      expect(problem.includes("CAL-02")).toBe(said.length > 0)

      return said
    }

    // 5% of 48 is 2.4.
    expect(at(50.39)).toEqual([])
    expect(at(50.4)).toEqual([])
    expect(at(50.41)).toEqual(["CAL-02 is 5.02% off. The limit is 5%."])
    expect(at(45.6)).toEqual([])
    expect(at(45.59)).toEqual(["CAL-02 is 5.02% off. The limit is 5%."])
  })

  it("keeps a guess, and drops one nobody wrote", () => {
    const quote = "A guess by the shift leader"

    expect(
      on(row("CAL-04", { source: quote })).leftOf([
        noteAt(BASELINE_NOT_MEASURED, ["calibration", "CAL-04", "source"], {
          quote,
        }),
      ])
    ).toMatchObject([
      {
        mode: "note",
        rowId: "CAL-04",
        reason:
          "A simulation can only be judged against measured or design data.",
      },
    ])
    expect(
      on(saved).leftOf([
        noteAt(BASELINE_NOT_MEASURED, ["calibration", "CAL-02", "source"], {
          quote: "rough guess",
        }),
      ])
    ).toEqual([])
  })

  it("tells the AI that a time study is measured, and that design data is no guess", () => {
    const { instructions } = on(saved).rule

    expect(instructions).toContain("A time study")
    expect(instructions).toContain("design data")
  })

  it("answers without a key with one note for each source with the word guess", () => {
    const practice = (source: string) => {
      const rules = on(row("CAL-04", { source }))

      return rules
        .leftOf(rules.rule.practice!(rules.sent))
        .map(({ rowId, quote }) => [rowId, quote])
    }

    expect(practice("A guess by the shift leader")).toEqual([
      ["CAL-04", "A guess by the shift leader"],
    ])
    expect(practice("Guess of the team")).toHaveLength(1)
    expect(practice("Guesstimate")).toEqual([])
    expect(practice("Value stream map")).toEqual([])
  })

  it("sends errors, sources, scenarios and limits, and can change no cell", () => {
    const rules = on({
      ...row("CAL-04", { source: "A guess" }),
      throughputChart: "SECRET CHART",
    })

    expect(rules.text).toContain("Count at the press, every hour for 3 days")
    expect(rules.text).toContain("2.38%")
    expect(rules.text).toContain("[Simulation error limit] At most 5%")
    expect(rules.text).toContain("Resilient >1,000 kg/hr")
    expect(rules.text).not.toMatch(/SECRET|owner/i)

    const left = rules.leftOf(changesEverywhere(rules))

    expect(left).not.toEqual([])

    for (const each of left) {
      expect(each).toMatchObject({ mode: "note", cells: {} })
    }
  })
})
