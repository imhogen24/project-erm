import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { FEA_RESULTS, VV_CHARTER } from "@/lib/tool-id"
import { sampleCharter, sampleResults } from "@/scripts/db/seed-simulation"
import { materialOfScreen } from "@/server/ai-check/material"
import { withStarts } from "@/server/limits/read-limits"

import { feaResults } from "./fea-results"
import {
  BENDS_TOO_FAR,
  feaResultsAiCheck,
  FIRST_MODE_TOO_LOW,
  NEAR_DRIVING_FREQUENCY,
  OPEN_HOTSPOT,
  WEAK_SAFETY_FACTOR,
} from "./fea-results-ai"
import { gate } from "./gate"
import { CLOSED, OPEN } from "./lists"
import { vvCharter } from "./vv-charter"

const withIds = (rows: readonly JsonObject[], prefix: string, digits: number) =>
  rows.map((row, index) => ({
    ...row,
    id: row.id ?? `${prefix}${String(index + 1).padStart(digits, "0")}`,
  }))

function makeResultsData(overrides?: {
  materials?: JsonObject[]
  cases?: JsonObject[]
  results?: JsonObject[]
  hotspots?: JsonObject[]
  limits?: { min_safety_factor?: number | null; min_first_mode?: number | null }
}) {
  const charter: JsonObject = {
    solver: "SECRET SOLVER STACK",
    materials: withIds(
      overrides?.materials ?? tableOf(sampleCharter, "materials"),
      "VVM-",
      2
    ),
    cases: withIds(
      overrides?.cases ?? tableOf(sampleCharter, "cases"),
      "SIM-",
      2
    ),
  }

  const values: JsonObject = {
    results: overrides?.results ?? tableOf(sampleResults, "results"),
    hotspots: withIds(
      overrides?.hotspots ?? tableOf(sampleResults, "hotspots"),
      "OPT-",
      2
    ),
    contourPlots: { elements: [{ text: "SECRET CONTOUR PLOTS" }] },
  }

  const around: Around = {
    limits: withStarts({
      min_safety_factor: 2,
      min_first_mode: 30,
      ...overrides?.limits,
    }),
    records: { [VV_CHARTER]: charter },
  }

  return { values, charter, around }
}

describe("02D-P4.3 FEA Results & Opt AI rules", () => {
  const { find } = feaResultsAiCheck.warnings!
  const g45 = gate.checks.find(({ id }) => id === "G-4.5")!
  const g46 = gate.checks.find(({ id }) => id === "G-4.6")!

  it("sends results with Yield, Actual FoS, Allowed Defl and Result, hotspots without Owner, and materials & load cases", () => {
    const data = makeResultsData()

    const material = materialOfScreen({
      screen: { tool: feaResults, values: data.values },
      otherScreens: {
        [VV_CHARTER]: { tool: vvCharter, values: data.charter },
      },
      rule: feaResultsAiCheck,
      around: data.around,
    })!

    expect(material.text).toContain("SIM-05")
    expect(material.text).toContain("Yield Sy (MPa)")
    expect(material.text).toContain("Actual FoS")
    expect(material.text).toContain("Allowed Defl (mm)")
    expect(material.text).toContain("OPT-03")
    expect(material.text).toContain("VVM-01")
    expect(material.text).not.toContain("DE, AN")
    expect(material.text).not.toContain("[pick: owner")
    expect(material.text).not.toContain("SECRET CONTOUR PLOTS")
    expect(material.text).not.toContain("SECRET SOLVER STACK")
  })

  it("flags Weak safety factor, Bends too far and First mode too low at/under/over limits, agreeing with G-4.5", () => {
    const failing = makeResultsData({
      results: tableOf(sampleResults, "results").map((row) =>
        row.id === "SIM-05"
          ? { ...row, stress: 121, deflection: 1.01, mode: 29.9 }
          : row
      ),
      hotspots: tableOf(sampleResults, "hotspots").map((row) => ({
        ...row,
        status: CLOSED,
      })),
    })

    const warnings = find({ values: failing.values, around: failing.around })

    expect(
      warnings
        .filter(({ kind }) => kind !== OPEN_HOTSPOT)
        .map(({ kind, key, sentence }) => ({ kind, key, sentence }))
    ).toEqual([
      {
        kind: WEAK_SAFETY_FACTOR,
        key: "SIM-05",
        sentence: "SIM-05 has a safety factor of 1.776, below 2.0.",
      },
      {
        kind: BENDS_TOO_FAR,
        key: "SIM-05",
        sentence: "SIM-05 bends 1.01 mm, more than 1 mm.",
      },
      {
        kind: FIRST_MODE_TOO_LOW,
        key: "SIM-05",
        sentence: "SIM-05 has a first mode of 29.9 Hz, below 30 Hz.",
      },
    ])

    const gateProblem = g45.run({
      records: {
        [VV_CHARTER]: failing.charter,
        [FEA_RESULTS]: failing.values,
      },
      limits: failing.around.limits,
    }).problem!

    expect(gateProblem).toContain("SIM-05 has a safety factor of 1.776, below 2.0")
    expect(gateProblem).toContain("SIM-05 bends 1.01 mm, more than 1 mm")
    expect(gateProblem).toContain("SIM-05 has a first mode of 29.9 Hz, below 30 Hz")

    const atLimits = makeResultsData({
      results: tableOf(sampleResults, "results").map((row) =>
        row.id === "SIM-05"
          ? { ...row, stress: 107.5, deflection: 1, mode: 30 }
          : row
      ),
      hotspots: tableOf(sampleResults, "hotspots").map((row) => ({
        ...row,
        status: CLOSED,
      })),
    })

    expect(find({ values: atLimits.values, around: atLimits.around })).toEqual([])
    expect(
      g45.run({
        records: {
          [VV_CHARTER]: atLimits.charter,
          [FEA_RESULTS]: atLimits.values,
        },
        limits: atLimits.around.limits,
      }).problem
    ).toBeUndefined()

    const justWeak = makeResultsData({
      results: tableOf(sampleResults, "results").map((row) =>
        row.id === "SIM-05" ? { ...row, stress: 107.6, mode: 60 } : row
      ),
      hotspots: tableOf(sampleResults, "hotspots").map((row) => ({
        ...row,
        status: CLOSED,
      })),
    })

    expect(
      find({ values: justWeak.values, around: justWeak.around }).filter(
        ({ kind }) => kind === WEAK_SAFETY_FACTOR
      )
    ).toEqual([
      expect.objectContaining({
        key: "SIM-05",
        sentence: "SIM-05 has a safety factor of 1.998, below 2.0.",
      }),
    ])
  })

  it("flags Near a driving frequency on SIM-05 at 46.5 Hz, ignores ranges like '0 Hz to 200 Hz sweep', and ignores non-vibration cases", () => {
    const sample = makeResultsData()
    const warnings = find({ values: sample.values, around: sample.around })

    expect(
      warnings.filter(({ kind }) => kind === NEAR_DRIVING_FREQUENCY)
    ).toEqual([
      {
        kind: NEAR_DRIVING_FREQUENCY,
        place: {
          type: "rowCell",
          field: "results",
          rowId: "SIM-05",
          column: "mode",
        },
        key: "SIM-05",
        sentence: "SIM-05 has a first mode of 46.5 Hz, near 2 × 23.3 Hz.",
      },
    ])

    const at60 = makeResultsData({
      results: tableOf(sampleResults, "results").map((row) =>
        row.id === "SIM-05" ? { ...row, mode: 60 } : row
      ),
    })

    expect(
      find({ values: at60.values, around: at60.around }).filter(
        ({ kind }) => kind === NEAR_DRIVING_FREQUENCY
      )
    ).toEqual([])

    // Range with Hz on the lower bound ("0 Hz to 200 Hz sweep") is not a driving frequency.
    const rangeWithHz = makeResultsData({
      cases: tableOf(sampleCharter, "cases").map((row, i) =>
        i === 4 ? { ...row, applied: "0 Hz to 200 Hz sweep" } : row
      ),
      results: tableOf(sampleResults, "results").map((row) =>
        row.id === "SIM-05" ? { ...row, mode: 190 } : row
      ),
    })

    expect(
      find({ values: rangeWithHz.values, around: rangeWithHz.around }).filter(
        ({ kind }) => kind === NEAR_DRIVING_FREQUENCY
      )
    ).toEqual([])

    // Non-vibration case (Static only) with "20 Hz fan" and mode 20 -> no warning.
    const staticCase = makeResultsData({
      cases: tableOf(sampleCharter, "cases").map((row, i) =>
        i === 2 ? { ...row, methods: "Static", applied: "20 Hz fan" } : row
      ),
      results: tableOf(sampleResults, "results").map((row) =>
        row.id === "SIM-03" ? { ...row, mode: 20 } : row
      ),
    })

    expect(
      find({ values: staticCase.values, around: staticCase.around }).filter(
        ({ key }) => key === "SIM-03"
      )
    ).toEqual([])
  })

  it("flags Open hotspot for Re-Run Pending, Open, or Closed on a failing case, agreeing with G-4.6", () => {
    const data = makeResultsData()

    expect(
      find({ values: data.values, around: data.around }).filter(
        ({ kind }) => kind === OPEN_HOTSPOT
      )
    ).toEqual([
      {
        kind: OPEN_HOTSPOT,
        place: {
          type: "rowCell",
          field: "hotspots",
          rowId: "OPT-03",
          column: "status",
        },
        key: "OPT-03",
        sentence: "OPT-03 is not closed.",
      },
    ])

    expect(
      g46.run({
        records: { [VV_CHARTER]: data.charter, [FEA_RESULTS]: data.values },
        limits: data.around.limits,
      }).problem
    ).toBe("Not closed: OPT-03.")

    const mixed = makeResultsData({
      hotspots: [
        ...tableOf(sampleResults, "hotspots").map((row, i) =>
          i === 2 ? { ...row, status: CLOSED } : row
        ),
        {
          loadCase: "SIM-01",
          hotspot: "Another spot",
          change: "Added fillet",
          factorBefore: 1.8,
          owner: "DE",
          status: OPEN,
        },
        {
          loadCase: "",
          hotspot: "",
          change: "",
          owner: "",
          status: OPEN,
        },
      ],
    })

    expect(
      find({ values: mixed.values, around: mixed.around })
        .filter(({ kind }) => kind === OPEN_HOTSPOT)
        .map(({ key }) => key)
    ).toEqual(["OPT-04"])
  })
})
