import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { reconcileScreenAi } from "@/lib/ai-warnings"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import {
  CAD_CLASH_DFMA,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  MATH_GROUPS,
  PRELIM_LAYOUT,
} from "@/lib/tool-id"
import { sampleConstrReqs, sampleMathGroups } from "@/scripts/db/seed-layout"
import {
  sampleCadDfma,
  sampleDefinitiveSpec,
} from "@/scripts/db/seed-layout-rest"
import { checkedScreenSuggestions } from "@/server/ai-check/checks"
import { materialOfScreen, snapshotOfScreen } from "@/server/ai-check/material"
import type { ScreenAiAnswer } from "@/server/ai-check/schema"
import { withStarts } from "@/server/limits/read-limits"

import { constrReqsLoads } from "./constr-reqs-loads"
import {
  constrReqsLoadsAiCheck,
  FACTOR_DOES_NOT_FIT_DUTY,
  TOLERANCE_FOR_SOMETHING_ELSE,
} from "./constr-reqs-loads-ai"
import { definitiveSpec } from "./definitive-spec"
import {
  definitiveSpecAiCheck,
  NOT_FOR_FOOD,
  OVER_BUDGET,
  TOO_MANY_PARTS,
} from "./definitive-spec-ai"
import { gate } from "./gate"
import { mathGroups } from "./math-groups"
import {
  LOAD_LEFT_OUT,
  mathGroupsAiCheck,
  NUMBERS_DO_NOT_AGREE,
  OUTSIDE_ITS_LIMIT,
  WEAK_SAFETY_FACTOR,
} from "./math-groups-ai"

const withIds = (rows: readonly JsonObject[], prefix: string, digits: number) =>
  rows.map((row, index) => ({
    ...row,
    id: row.id ?? `${prefix}${String(index + 1).padStart(digits, "0")}`,
  }))

function makeConstrData(overrides?: {
  requirements?: JsonObject[]
  loads?: JsonObject[]
}) {
  const values: JsonObject = {
    winningConcept: "SECRET WINNING CONCEPT",
    requirements: withIds(
      overrides?.requirements ?? tableOf(sampleConstrReqs, "requirements"),
      "RQN-",
      2
    ),
    loads: withIds(
      overrides?.loads ?? tableOf(sampleConstrReqs, "loads"),
      "LD-",
      2
    ),
  }

  const around: Around = { limits: withStarts({}), records: {} }

  return { values, around }
}

function makeMathData(overrides?: {
  groups?: JsonObject[]
  calculations?: JsonObject[]
  loads?: JsonObject[]
  min_safety_factor?: number | null
}) {
  const constrValues = makeConstrData({ loads: overrides?.loads }).values

  const values: JsonObject = {
    groups: withIds(
      overrides?.groups ?? tableOf(sampleMathGroups, "groups"),
      "CG-",
      2
    ),
    calculations: withIds(
      overrides?.calculations ?? tableOf(sampleMathGroups, "calculations"),
      "MM-",
      1
    ),
  }

  const around: Around = {
    limits: withStarts({
      min_safety_factor:
        overrides?.min_safety_factor === undefined
          ? 2
          : overrides.min_safety_factor,
    }),
    records: { [CONSTR_REQS]: constrValues },
  }

  return { values, constrValues, around }
}

function makeDefinitiveData(overrides?: {
  parts?: JsonObject[]
  budget_cap?: number | null
  dfm01Target?: number | undefined
}) {
  const mathValues = makeMathData().values

  const cadValues: JsonObject = {
    ...sampleCadDfma,
    dfma: tableOf(sampleCadDfma, "dfma").map((row) =>
      row.id === "DFM-01"
        ? {
            ...row,
            target:
              "dfm01Target" in (overrides ?? {})
                ? (overrides!.dfm01Target ?? null)
                : (row.target ?? null),
          }
        : row
    ),
  }

  const values: JsonObject = {
    parts: withIds(
      overrides?.parts ?? tableOf(sampleDefinitiveSpec, "parts"),
      "PRT-",
      2
    ),
    definitiveLayout: { elements: [{ text: "SECRET LAYOUT DRAWING" }] },
  }

  const around: Around = {
    limits: withStarts({
      budget_cap:
        overrides?.budget_cap === undefined ? 4200 : overrides.budget_cap,
    }),
    records: {
      [MATH_GROUPS]: mathValues,
      [CAD_CLASH_DFMA]: cadValues,
    },
  }

  return { values, around }
}

describe("02C screens that do not get AI rules", () => {
  it("leaves Prelim Layout and CAD Clash & DFMA without AI rules", () => {
    expect(screenAiCheckOf(PRELIM_LAYOUT)).toBeUndefined()
    expect(screenAiCheckOf(CAD_CLASH_DFMA)).toBeUndefined()
  })
})

describe("02C-P5a.1-2 Constr Reqs & Loads AI rules", () => {
  const resolved = screenAiCheckOf(CONSTR_REQS)!

  const run = (data: ReturnType<typeof makeConstrData>, answer: ScreenAiAnswer) => {
    const material = materialOfScreen({
      screen: { tool: constrReqsLoads, values: data.values },
      rule: constrReqsLoadsAiCheck,
      around: data.around,
    })!

    const now = snapshotOfScreen({
      screen: { tool: constrReqsLoads, values: data.values },
      rule: constrReqsLoadsAiCheck,
    })

    return {
      material,
      kept: checkedScreenSuggestions(answer, {
        rule: resolved.rule,
        kinds: resolved.kinds,
        material,
        now,
        findings: [],
        earlier: [],
      }),
    }
  }

  it("sends requirements without Complete? and loads with Design Load, never winningConcept", () => {
    const data = makeConstrData()

    const material = materialOfScreen({
      screen: { tool: constrReqsLoads, values: data.values },
      rule: constrReqsLoadsAiCheck,
      around: data.around,
    })!

    expect(material.text).toContain("RQN-09")
    expect(material.text).toContain("Ra <= 1.6 um")
    expect(material.text).toContain("LD-03")
    expect(material.text).toContain("79.575 N.m")
    expect(material.text).not.toContain("SECRET WINNING CONCEPT")
    expect(material.text).not.toContain("Complete?")
  })

  it("keeps RQN-09 Tolerance for something else example as a note without changing cells", () => {
    const { kept } = run(makeConstrData(), {
      suggestions: [
        {
          kind: TOLERANCE_FOR_SOMETHING_ELSE,
          mode: "change",
          table: "requirements",
          row: "RQN-09",
          secondRow: null,
          cells: [{ cell: "tolerance", value: "2 L/min" }],
          why: "The requirement asks for rinse flow and drainage, while the tolerance sets surface roughness.",
          quote: "Ra <= 1.6 um",
        },
      ],
    })

    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({
      kind: TOLERANCE_FOR_SOMETHING_ELSE,
      mode: "note",
      tableKey: "requirements",
      rowId: "RQN-09",
      cells: {},
      quote: "Ra <= 1.6 um",
    })
  })

  it("drops Factor does not fit the duty at 1.5 or more (LD-03 at 2.5) and keeps below 1.5", () => {
    // LD-03 has factor 2.5 -> dropped; LD-02 has factor 1.5 -> dropped; empty factor -> dropped; 1.49 -> kept.
    const data = makeConstrData({
      loads: tableOf(sampleConstrReqs, "loads").map((row, index) => {
        if (index === 0) {
          return { ...row, factor: 1.49, basis: "Shock" }
        }

        if (index === 3) {
          return { ...row, factor: "", basis: "Shock" }
        }

        return row
      }),
    })

    const { kept } = run(data, {
      suggestions: [
        {
          kind: FACTOR_DOES_NOT_FIT_DUTY,
          mode: "note",
          table: "loads",
          row: "LD-03",
          secondRow: null,
          cells: [{ cell: "factor", value: null }],
          why: "Shock load needs a higher factor.",
          quote: "Peak Tuber Jam Impact Shock Torque",
        },
        {
          kind: FACTOR_DOES_NOT_FIT_DUTY,
          mode: "note",
          table: "loads",
          row: "LD-02",
          secondRow: null,
          cells: [{ cell: "factor", value: null }],
          why: "Fatigue load needs a higher factor.",
          quote: "Fatigue",
        },
        {
          kind: FACTOR_DOES_NOT_FIT_DUTY,
          mode: "note",
          table: "loads",
          row: "LD-04",
          secondRow: null,
          cells: [{ cell: "factor", value: null }],
          why: "Shock load has no factor yet.",
          quote: "Manual Hopper Lid & Guard Latch Force",
        },
        {
          kind: FACTOR_DOES_NOT_FIT_DUTY,
          mode: "note",
          table: "loads",
          row: "LD-01",
          secondRow: null,
          cells: [{ cell: "factor", value: null }],
          why: "Shock load has factor 1.49.",
          quote: "Shock",
        },
      ],
    })

    expect(kept.map(({ rowId }) => rowId)).toEqual(["LD-01"])
  })
})

describe("02C-P5a.3-4 Math & Constr Groups AI rules", () => {
  const resolved = screenAiCheckOf(MATH_GROUPS)!
  const { find } = mathGroupsAiCheck.warnings!
  const g34 = gate.checks.find(({ id }) => id === "G-3.4")!

  const run = (data: ReturnType<typeof makeMathData>, answer: ScreenAiAnswer) => {
    const otherScreens = {
      [CONSTR_REQS]: { tool: constrReqsLoads, values: data.constrValues },
    }

    const material = materialOfScreen({
      screen: { tool: mathGroups, values: data.values },
      otherScreens,
      rule: mathGroupsAiCheck,
      around: data.around,
    })!

    const now = snapshotOfScreen({
      screen: { tool: mathGroups, values: data.values },
      otherScreens,
      rule: mathGroupsAiCheck,
    })

    return {
      material,
      kept: checkedScreenSuggestions(answer, {
        rule: resolved.rule,
        kinds: resolved.kinds,
        material,
        now,
        findings: [],
        earlier: [],
        warnings: find({ values: data.values, around: data.around }),
      }),
    }
  }

  it("sends groups without Status/Model Results, filled inputs with labels, results, factor, Pass?, and 02C-P5a.1-2 context", () => {
    const data = makeMathData()

    const material = materialOfScreen({
      screen: { tool: mathGroups, values: data.values },
      otherScreens: {
        [CONSTR_REQS]: { tool: constrReqsLoads, values: data.constrValues },
      },
      rule: mathGroupsAiCheck,
      around: data.around,
    })!

    expect(material.text).toContain("CG-01")
    expect(material.text).toContain("Torque (N·m)")
    expect(material.text).toContain("31.83")
    expect(material.text).toContain("Safety Factor / Ratio")
    expect(material.text).toContain("Pass?")
    expect(material.text).toContain("79.575 N.m")
    expect(material.text).toContain("RQN-01")
    expect(material.text).not.toContain("[pick: status | Status]")
  })

  it("flags Weak safety factor at, just under and just over 2.0 and agrees with G-3.4", () => {
    // MM-7: 190 / 110 = 1.727 (< 2.0) -> Weak safety factor.
    const weak = makeMathData({
      calculations: tableOf(sampleMathGroups, "calculations").map((row, i) =>
        i === 6 ? { ...row, overturningMoment: 110 } : row
      ),
    })

    expect(find({ values: weak.values, around: weak.around })).toEqual([
      {
        kind: WEAK_SAFETY_FACTOR,
        place: {
          type: "rowCell",
          field: "calculations",
          rowId: "MM-7",
          column: "ratio",
        },
        key: "MM-7",
        sentence: "MM-7 has a safety factor of 1.727, below 2.0.",
      },
    ])
    expect(
      g34.run({
        records: { [MATH_GROUPS]: weak.values },
        limits: weak.around.limits,
      }).problem
    ).toContain("MM-7 has a safety factor of 1.727, below 2.0")

    // Just under 2.0: 190 / 95.01 = 1.99978... -> cuts to 1.999, fails!
    const justUnder = makeMathData({
      calculations: tableOf(sampleMathGroups, "calculations").map((row, i) =>
        i === 6 ? { ...row, overturningMoment: 95.01 } : row
      ),
    })

    expect(find({ values: justUnder.values, around: justUnder.around })).toEqual([
      expect.objectContaining({
        kind: WEAK_SAFETY_FACTOR,
        key: "MM-7",
        sentence: "MM-7 has a safety factor of 1.999, below 2.0.",
      }),
    ])
    expect(
      g34.run({
        records: { [MATH_GROUPS]: justUnder.values },
        limits: justUnder.around.limits,
      }).problem
    ).toContain("MM-7 has a safety factor of 1.999, below 2.0")

    // Exactly 2.0: 190 / 95 = 2.0 -> passes, no warning!
    const atLimit = makeMathData({
      calculations: tableOf(sampleMathGroups, "calculations").map((row, i) =>
        i === 6 ? { ...row, overturningMoment: 95 } : row
      ),
    })

    expect(find({ values: atLimit.values, around: atLimit.around })).toEqual([])
    expect(
      g34.run({
        records: { [MATH_GROUPS]: atLimit.values },
        limits: atLimit.around.limits,
      }).problem
    ).toBeUndefined()

    // Just over 2.0: 190 / 94.9 = 2.002 -> passes, no warning!
    const overLimit = makeMathData({
      calculations: tableOf(sampleMathGroups, "calculations").map((row, i) =>
        i === 6 ? { ...row, overturningMoment: 94.9 } : row
      ),
    })

    expect(find({ values: overLimit.values, around: overLimit.around })).toEqual([])
  })

  it("flags Outside its limit for AT_MOST, AT_LEAST and impossible clearance, agreeing with G-3.4", () => {
    const failing = makeMathData({
      calculations: tableOf(sampleMathGroups, "calculations").map((row, i) => {
        if (i === 0) {
          return { ...row, speed: 700 }
        }

        if (i === 4) {
          return { ...row, shellRadius: 150 }
        }

        if (i === 7) {
          return { ...row, bearingLoad: 5 }
        }

        return row
      }),
    })

    const warnings = find({ values: failing.values, around: failing.around })

    expect(warnings.map(({ kind, key, sentence }) => ({ kind, key, sentence }))).toEqual([
      {
        kind: OUTSIDE_ITS_LIMIT,
        key: "MM-1",
        sentence: "MM-1 is over its limit.",
      },
      {
        kind: OUTSIDE_ITS_LIMIT,
        key: "MM-5",
        sentence: "MM-5 has no clearance.",
      },
      {
        kind: OUTSIDE_ITS_LIMIT,
        key: "MM-8",
        sentence: "MM-8 is under its limit.",
      },
    ])

    const gateProblem = g34.run({
      records: { [MATH_GROUPS]: failing.values },
      limits: failing.around.limits,
    }).problem!

    for (const warning of warnings) {
      expect(gateProblem).toContain(warning.sentence.slice(0, -1))
    }

    // At the exact limit (speed = 10 / (pi * 0.3 / 60) -> let's test limit exact match).
    const atExactLimit = makeMathData({
      calculations: tableOf(sampleMathGroups, "calculations").map((row, i) =>
        i === 0 ? { ...row, limit: 7.068583 } : row
      ),
    })

    expect(find({ values: atExactLimit.values, around: atExactLimit.around })).toEqual([])
  })

  it("checks every Load left out rule and example (MM-3, 500 refused, MM-4 downgrade, equal design load, no load named)", () => {
    const data = makeMathData()

    const { kept } = run(data, {
      suggestions: [
        // Example 1: MM-3 nominal 31.83, LD-03 design load 79.575 -> kept as note.
        {
          kind: LOAD_LEFT_OUT,
          mode: "note",
          table: "calculations",
          row: "MM-3",
          secondRow: null,
          cells: [{ cell: "torque", value: null }],
          why: "LD-03 has a design load of 79.575.",
          quote: "Shaft torsional shear stress",
        },
        // Example 2: 500 is nowhere -> Why refused -> dropped.
        {
          kind: LOAD_LEFT_OUT,
          mode: "note",
          table: "calculations",
          row: "MM-3",
          secondRow: null,
          cells: [{ cell: "torque", value: null }],
          why: "LD-03 needs 500.",
          quote: "Shaft torsional shear stress",
        },
        // Example 3: MM-4 with Why of MM-3 and a new value of 90 -> note without value.
        {
          kind: LOAD_LEFT_OUT,
          mode: "change",
          table: "calculations",
          row: "MM-4",
          secondRow: null,
          cells: [{ cell: "bendingMoment", value: "90" }],
          why: "LD-03 has a design load of 79.575.",
          quote: "Shaft bending stress under drum load",
        },
        // Names no load -> dropped.
        {
          kind: LOAD_LEFT_OUT,
          mode: "note",
          table: "calculations",
          row: "MM-6",
          secondRow: null,
          cells: [{ cell: "load", value: null }],
          why: "Use the design load with its factor.",
          quote: "Frame beam mid-span deflection",
        },
      ],
    })

    expect(kept).toHaveLength(2)
    expect(kept[0]).toMatchObject({
      kind: LOAD_LEFT_OUT,
      mode: "note",
      rowId: "MM-3",
      cells: {},
      reason: "LD-03 has a design load of 79.575.",
    })
    expect(kept[1]).toMatchObject({
      kind: LOAD_LEFT_OUT,
      mode: "note",
      rowId: "MM-4",
      cells: {},
      reason: "LD-03 has a design load of 79.575.",
    })

    // When MM-3 already has torque 79.575 (equals LD-03 design load) -> dropped!
    const fixedTorque = makeMathData({
      calculations: tableOf(sampleMathGroups, "calculations").map((row, i) =>
        i === 2 ? { ...row, torque: 79.575 } : row
      ),
    })

    const afterFix = run(fixedTorque, {
      suggestions: [
        {
          kind: LOAD_LEFT_OUT,
          mode: "note",
          table: "calculations",
          row: "MM-3",
          secondRow: null,
          cells: [{ cell: "torque", value: null }],
          why: "LD-03 has a design load of 79.575.",
          quote: "Shaft torsional shear stress",
        },
      ],
    })

    expect(afterFix.kept).toEqual([])

    // When the named load has no factor (no design load) -> dropped!
    const noFactorLoad = makeMathData({
      loads: tableOf(sampleConstrReqs, "loads").map((row, i) =>
        i === 2 ? { ...row, factor: "" } : row
      ),
    })

    const afterNoFactor = run(noFactorLoad, {
      suggestions: [
        {
          kind: LOAD_LEFT_OUT,
          mode: "note",
          table: "calculations",
          row: "MM-3",
          secondRow: null,
          cells: [{ cell: "torque", value: null }],
          why: "LD-03 has no dynamic factor applied here.",
          quote: "Shaft torsional shear stress",
        },
      ],
    })

    expect(afterNoFactor.kept).toEqual([])
  })

  it("checks Numbers do not agree: drops missing secondRow, missing shared input, or equal numbers; keeps differing shared input", () => {
    const data = makeMathData({
      calculations: tableOf(sampleMathGroups, "calculations").map((row, i) =>
        i === 3 ? { ...row, diameter: 25 } : row
      ),
    })

    const { kept } = run(data, {
      suggestions: [
        // No second row -> dropped.
        {
          kind: NUMBERS_DO_NOT_AGREE,
          mode: "note",
          table: "calculations",
          row: "MM-3",
          secondRow: null,
          cells: [{ cell: "diameter", value: null }],
          why: "Diameter differs.",
          quote: "Shaft torsional shear stress",
        },
        // MM-6 has no diameter input -> dropped.
        {
          kind: NUMBERS_DO_NOT_AGREE,
          mode: "note",
          table: "calculations",
          row: "MM-3",
          secondRow: "MM-6",
          cells: [{ cell: "diameter", value: null }],
          why: "MM-3 and MM-6 disagree.",
          quote: "Shaft torsional shear stress",
        },
        // MM-1 and MM-2 both have speed = 450 (same number) -> dropped.
        {
          kind: NUMBERS_DO_NOT_AGREE,
          mode: "note",
          table: "calculations",
          row: "MM-1",
          secondRow: "MM-2",
          cells: [{ cell: "speed", value: null }],
          why: "Speed differs.",
          quote: "Drum peripheral speed",
        },
        // MM-3 has diameter 30, MM-4 has diameter 25 -> kept as note!
        {
          kind: NUMBERS_DO_NOT_AGREE,
          mode: "note",
          table: "calculations",
          row: "MM-3",
          secondRow: "MM-4",
          cells: [{ cell: "diameter", value: null }],
          why: "MM-3 uses diameter 30 while MM-4 uses 25.",
          quote: "Shaft torsional shear stress",
        },
      ],
    })

    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({
      kind: NUMBERS_DO_NOT_AGREE,
      mode: "note",
      rowId: "MM-3",
      secondRowId: "MM-4",
      cells: {},
    })
  })
})

describe("02C-P5b.1-2 Definitive Spec AI rules", () => {
  const resolved = screenAiCheckOf(DEFINITIVE_SPEC)!
  const { find } = definitiveSpecAiCheck.warnings!
  const g37 = gate.checks.find(({ id }) => id === "G-3.7")!

  it("sends parts without CAD file names or drawings, plus totals, budget cap, calculations and DFM-01 target", () => {
    const data = makeDefinitiveData()

    const material = materialOfScreen({
      screen: { tool: definitiveSpec, values: data.values },
      rule: definitiveSpecAiCheck,
      around: data.around,
    })!

    expect(material.text).toContain("PRT-09")
    expect(material.text).toContain("GHS 4,280")
    expect(material.text).toContain("GHS 4,200")
    expect(material.text).toContain("30 parts")
    expect(material.text).toContain("Shaft torsional shear stress")
    expect(material.text).not.toContain("IGA-CP-FRM-001.iam")
    expect(material.text).not.toContain("cadFileName")
    expect(material.text).not.toContain("SECRET LAYOUT DRAWING")
  })

  it("flags Over budget at, just under and just over the budget cap and agrees with G-3.7", () => {
    // 4,280 vs 4,200 cap -> GHS 80 over.
    const over = makeDefinitiveData()

    expect(find({ values: over.values, around: over.around })).toEqual([
      expect.objectContaining({
        kind: OVER_BUDGET,
        place: { type: "table", field: "parts" },
        key: "budget",
        sentence: "The parts cost GHS 4,280, GHS 80 over the budget cap.",
      }),
    ])
    expect(
      g37.run({
        records: { [DEFINITIVE_SPEC]: over.values },
        limits: over.around.limits,
      }).problem
    ).toBe("The parts cost GHS 4,280, GHS 80 over the budget cap.")

    // Exactly 4,200 (motor 870) -> no warning, G-3.7 passes!
    const exact = makeDefinitiveData({
      parts: tableOf(sampleDefinitiveSpec, "parts").map((row) =>
        row.name === "1.5 kW Electric Motor" ? { ...row, unitCost: 870 } : row
      ),
    })

    expect(find({ values: exact.values, around: exact.around })).toEqual([])
    expect(
      g37.run({
        records: { [DEFINITIVE_SPEC]: exact.values },
        limits: exact.around.limits,
      }).problem
    ).toBeUndefined()

    // Just over: 4,200.01 -> warning, agrees with G-3.7!
    const justOver = makeDefinitiveData({
      parts: tableOf(sampleDefinitiveSpec, "parts").map((row) =>
        row.name === "1.5 kW Electric Motor"
          ? { ...row, unitCost: 870.01 }
          : row
      ),
    })

    const justOverWarnings = find({
      values: justOver.values,
      around: justOver.around,
    })

    expect(justOverWarnings).toHaveLength(1)
    expect(justOverWarnings[0]?.sentence).toBe(
      g37.run({
        records: { [DEFINITIVE_SPEC]: justOver.values },
        limits: justOver.around.limits,
      }).problem
    )

    // Unset budget cap -> no Over budget warning.
    const noCap = makeDefinitiveData({ budget_cap: null })

    expect(find({ values: noCap.values, around: noCap.around })).toEqual([])
  })

  it("flags Too many parts at 31 vs target 30, not at 30 or 29 or without target", () => {
    const basePart = tableOf(sampleDefinitiveSpec, "parts")[0]!

    const partsOfCount = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        ...basePart,
        id: `PRT-${String(index + 1).padStart(2, "0")}`,
        name: `Part ${index + 1}`,
        unitCost: 10,
      }))

    const at29 = makeDefinitiveData({ parts: partsOfCount(29), dfm01Target: 30 })
    const at30 = makeDefinitiveData({ parts: partsOfCount(30), dfm01Target: 30 })
    const at31 = makeDefinitiveData({ parts: partsOfCount(31), dfm01Target: 30 })

    const noTarget = makeDefinitiveData({
      parts: partsOfCount(31),
      dfm01Target: undefined,
    })

    expect(find({ values: at29.values, around: at29.around })).toEqual([])
    expect(find({ values: at30.values, around: at30.around })).toEqual([])
    expect(find({ values: at31.values, around: at31.around })).toEqual([
      expect.objectContaining({
        kind: TOO_MANY_PARTS,
        place: { type: "table", field: "parts" },
        key: "count",
        sentence: "31 parts, above the target of 30.",
      }),
    ])
    expect(find({ values: noTarget.values, around: noTarget.around })).toEqual([])
  })

  it("keeps the PRT-09 Not for food example and practice helper finds parts with Mild steel", () => {
    const data = makeDefinitiveData({
      parts: tableOf(sampleDefinitiveSpec, "parts").map((row, index) =>
        index === 8 ? { ...row, material: "S235JR Mild Steel" } : row
      ),
    })

    const material = materialOfScreen({
      screen: { tool: definitiveSpec, values: data.values },
      rule: definitiveSpecAiCheck,
      around: data.around,
    })!

    const now = snapshotOfScreen({
      screen: { tool: definitiveSpec, values: data.values },
      rule: definitiveSpecAiCheck,
    })

    const kept = checkedScreenSuggestions(
      {
        suggestions: [
          {
            kind: NOT_FOR_FOOD,
            mode: "change",
            table: "parts",
            row: "PRT-09",
            secondRow: null,
            cells: [{ cell: "material", value: "AISI 304 SS" }],
            why: "Discharge Chute touches food.",
            quote: "Discharge Chute",
          },
        ],
      },
      {
        rule: resolved.rule,
        kinds: resolved.kinds,
        material,
        now,
        findings: [],
        earlier: [],
      }
    )

    expect(kept).toHaveLength(1)
    expect(kept[0]).toMatchObject({
      kind: NOT_FOR_FOOD,
      mode: "note",
      rowId: "PRT-09",
      cells: {},
      quote: "Discharge Chute",
    })

    // Practice helper emits Not for food for every part whose material contains "Mild".
    const practiced = definitiveSpecAiCheck.practice!(material.sent)

    const checkedPractice = checkedScreenSuggestions(
      { suggestions: practiced },
      {
        rule: resolved.rule,
        kinds: resolved.kinds,
        material,
        now,
        findings: [],
        earlier: [],
      }
    )

    expect(checkedPractice.map(({ rowId, kind }) => ({ rowId, kind }))).toEqual([
      { rowId: "PRT-01", kind: NOT_FOR_FOOD },
      { rowId: "PRT-09", kind: NOT_FOR_FOOD },
    ])

    // Changing PRT-09 material to AISI 304 SS makes its note go.
    const storedNote = [
      {
        id: "note-9",
        entryKind: "note" as const,
        title: "Not for food",
        place: {
          type: "rowCell" as const,
          field: "parts",
          rowId: "PRT-09",
          column: "material",
        },
        why: "Discharge Chute touches food.",
        quote: "Discharge Chute",
        held: { material: "S235JR Mild Steel" },
      },
    ]

    expect(
      reconcileScreenAi({
        resolved,
        tool: definitiveSpec,
        values: data.values,
        around: data.around,
        stored: storedNote,
      })
    ).toHaveLength(1)

    const fixedParts = {
      ...data.values,
      parts: tableOf(data.values, "parts").map((row) =>
        row.id === "PRT-09" ? { ...row, material: "AISI 304 SS" } : row
      ),
    }

    expect(
      reconcileScreenAi({
        resolved,
        tool: definitiveSpec,
        values: fixedParts,
        around: data.around,
        stored: storedNote,
      })
    ).toEqual([])
  })
})
