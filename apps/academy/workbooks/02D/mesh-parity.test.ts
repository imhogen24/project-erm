import type { JsonObject } from "@imhogen/engine/db/schema"
import { sectionsOf } from "@imhogen/engine/pdf/record-document"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { toolAsShown } from "@imhogen/engine/records/shown-fields"
import {
  brokenIdPicks,
  brokenInheritedLinks,
} from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import { tableOf, type GateWork } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { liveValues, problemsIn, screensRead } from "@/lib/live-values"
import {
  meshDeltaOf,
  meshPasses,
  NO_CALC_RESULT,
  NOT_FINER,
  NOT_WHOLE,
  parityPasses,
  parityVarianceOf,
  percentText,
} from "@/lib/mesh-parity"
import {
  limitFieldsOf,
  limitOf,
  limitRules,
  startingLimits,
  type LimitsNow,
} from "@/lib/project-limits"
import { MATH_GROUPS, MESH_PARITY, VV_CHARTER } from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"
import { typedProblems } from "@/lib/typed-problems"
import { sampleMathGroups } from "@/scripts/db/seed-layout"
import { sampleMeshParity } from "@/scripts/db/seed-mesh-parity"
import { sampleCharter } from "@/scripts/db/seed-simulation"
import { usesOf } from "@/server/phases/phase-uses"

import { INVESTIGATE, NOTHING, PASS, REFINE_MESH } from "./lists"
import { meshParity } from "./mesh-parity"

const charter = withGivenIds(VV_CHARTER, undefined, sampleCharter)

const mathGroups = withGivenIds(MATH_GROUPS, undefined, sampleMathGroups)

const meshPayload: JsonObject = {
  ...withGivenIds(MESH_PARITY, undefined, sampleMeshParity),
  calculations: mathGroups.calculations!,
}

type Cells = Record<string, string | number | null>

const changed = (
  payload: JsonObject,
  table: string,
  id: string,
  cells: Cells
): JsonObject => ({
  ...payload,
  [table]: tableOf(payload, table).map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

const without = (payload: JsonObject, table: string, ids: string[]) => ({
  ...payload,
  [table]: tableOf(payload, table).filter(({ id }) => !ids.includes(String(id))),
})

type Given = {
  charter?: JsonObject
  mesh?: JsonObject
  limits?: Partial<LimitsNow>
}

const workOf = (given: Given = {}): GateWork => ({
  records: {
    [VV_CHARTER]: given.charter ?? charter,
    [MESH_PARITY]: given.mesh ?? meshPayload,
  },
  limits: { ...startingLimits, ...given.limits },
})

const run = (id: string, given?: Given) =>
  gateOf("02D")
    .checks.find((check) => check.id === id)!
    .run(workOf(given))

const shownIn = (table: string, id: string, given: Given = {}) => {
  const work = workOf(given)
  const values = work.records[MESH_PARITY]!
  const index = tableOf(values, table).findIndex((row) => row.id === id)

  return tableOf(liveValues(MESH_PARITY, values, work), table)[index]
}

const totals = (given: Given = {}) => {
  const work = workOf(given)

  return liveValues(MESH_PARITY, work.records[MESH_PARITY]!, work)
}

describe("mesh delta and verdict", () => {
  it.each([
    [44.2, 45.1, "1.996%", PASS],
    [52.4, 53.9, "2.783%", PASS],
    [26.8, 27.5, "2.545%", PASS],
    [19.6, 20.1, "2.488%", PASS],
    [118.2, 121, "2.314%", PASS],
    [95, 100, "5%", REFINE_MESH],
    [100, 95.5, "4.712%", PASS],
    [42, 45.1, "6.874%", REFINE_MESH],
  ])("medium %s, fine %s -> %s, %s", (medium, fine, expectedDelta, result) => {
    const delta = meshDeltaOf(medium, fine)
    const passed = meshPasses(delta, 5)

    expect(delta).toBeDefined()
    expect(percentText(delta!)).toBe(expectedDelta)
    expect(passed ? PASS : REFINE_MESH).toBe(result)
  })

  it("shows - when either stress is missing or not above 0", () => {
    for (const [medium, fine] of [
      [undefined, 45.1],
      [44.2, undefined],
      [0, 45.1],
      [44.2, 0],
      [-10, 45.1],
    ] as const) {
      const delta = meshDeltaOf(medium, fine)

      expect(delta).toBeUndefined()
      expect(meshPasses(delta, 5)).toBeUndefined()
    }
  })

  it("shows live values and totals for the sample and reacts immediately to edits", () => {
    expect(shownIn("meshStudy", "MSH-01")).toEqual({
      delta: "1.996%",
      result: PASS,
    })
    expect(totals()).toMatchObject({
      meshesConverged: "5 of 5",
      largestDelta: "2.783%",
      meshLimit: "Below 5%",
    })

    const mesh = changed(meshPayload, "meshStudy", "MSH-01", {
      mediumStress: 42,
    })

    expect(shownIn("meshStudy", "MSH-01", { mesh })).toEqual({
      delta: "6.874%",
      result: REFINE_MESH,
    })
    expect(totals({ mesh })).toMatchObject({
      meshesConverged: "4 of 5",
      largestDelta: "6.874%",
    })

    expect(totals({ limits: { mesh_change_limit: 2 } })).toMatchObject({
      meshesConverged: "1 of 5",
      meshLimit: "Below 2%",
    })
  })

  it("shows - for Result while a node count is missing, keeps delta, and fails G-4.3 as Not complete", () => {
    for (const missing of ["mediumNodes", "fineNodes"] as const) {
      const mesh = changed(meshPayload, "meshStudy", "MSH-01", {
        [missing]: null,
      })

      expect(shownIn("meshStudy", "MSH-01", { mesh })).toEqual({
        delta: "1.996%",
        result: NOTHING,
      })
      expect(totals({ mesh })).toMatchObject({
        meshesConverged: "4 of 5",
      })
      expect(run("G-4.3", { mesh })).toEqual({
        found: "4 of 5, largest delta 2.783%",
        problem: "Not complete: MSH-01.",
      })
    }
  })
})

describe("parity variance and verdict", () => {
  it.each([
    [43.8, 45.1, "2.968%", PASS],
    [0.21, 0.215, "2.381%", PASS],
    [0.14, 0.144, "2.857%", PASS],
    [10.9, 10.95, "0.459%", PASS],
    [4.1, 4.02, "1.951%", PASS],
    [100, 105, "5%", PASS],
    [100, 105.1, "5.1%", INVESTIGATE],
  ])("hand %s, FEA %s -> %s, %s", (hand, fea, expectedVar, result) => {
    const variance = parityVarianceOf(hand, fea)
    const passed = parityPasses(variance, 5)

    expect(variance).toBeDefined()
    expect(percentText(variance!)).toBe(expectedVar)
    expect(passed ? PASS : INVESTIGATE).toBe(result)
  })

  it("never passes division by 0 or missing values", () => {
    expect(parityVarianceOf(0, 0.1)).toBeUndefined()
    expect(parityPasses(parityVarianceOf(0, 0.1), 5)).toBeUndefined()
    expect(parityVarianceOf(undefined, 0.1)).toBeUndefined()
    expect(parityVarianceOf(10, 0)).toBeUndefined()
  })

  it.each([
    ["PAR-01", "MPa", "6.004", "2.931%", PASS],
    ["PAR-02", "mm", "0.212", "2.444%", PASS],
    ["PAR-03", "MPa", "32.067", "2.91%", PASS],
    ["PAR-04", "N·m", "31.831", "0.374%", PASS],
    ["PAR-05", NOTHING, "3.8", "2.105%", PASS],
  ])(
    "matches the 02C calculations for %s",
    (id, unit, handResult, variance, result) => {
      expect(shownIn("parity", id)).toEqual({
        unit,
        handResult,
        variance,
        result,
      })
    }
  )

  it("shows 6.595% and Investigate when PAR-01 FEA result is 6.4", () => {
    expect(totals()).toMatchObject({
      parityPassed: "5 of 5",
      largestVariance: "2.931%",
      parityLimit: "At most 5%",
    })

    const mesh = changed(meshPayload, "parity", "PAR-01", { feaResult: 6.4 })

    expect(shownIn("parity", "PAR-01", { mesh })).toEqual({
      unit: "MPa",
      handResult: "6.004",
      variance: "6.595%",
      result: INVESTIGATE,
    })
    expect(totals({ mesh })).toMatchObject({
      parityPassed: "4 of 5",
      largestVariance: "6.595%",
    })
  })
})

describe("G-4.3 Mesh converged and G-4.4 Simulation agrees with hand calculations", () => {
  it("both pass on the sample", () => {
    expect(run("G-4.3")).toEqual({ found: "5 of 5, largest delta 2.783%" })
    expect(run("G-4.4")).toEqual({ found: "5 of 5, largest variance 2.931%" })
  })

  it("G-4.3 reports too few rows first, refine mesh, incomplete rows and caps at five", () => {
    expect(
      run("G-4.3", { mesh: without(meshPayload, "meshStudy", ["MSH-05"]) })
    ).toEqual({
      found: "4 of 4, largest delta 2.783%",
      problem: "4 of 5 mesh studies.",
    })

    expect(
      run("G-4.3", {
        mesh: changed(meshPayload, "meshStudy", "MSH-02", {
          mediumStress: 50,
          fineStress: 53.9,
        }),
      })
    ).toMatchObject({
      problem: "Refine the mesh: MSH-02.",
    })

    expect(
      run("G-4.3", {
        mesh: changed(meshPayload, "meshStudy", "MSH-04", {
          fineNodes: 31200,
        }),
      })
    ).toMatchObject({
      problem: "Not complete: MSH-04.",
    })

    // A removed load case makes its mesh row incomplete.
    expect(
      run("G-4.3", { charter: without(charter, "cases", ["SIM-03"]) })
    ).toMatchObject({
      problem: "Not complete: MSH-03.",
    })

    // More than 5 failing rows: names five, then "and 3 more".
    const eightBad: JsonObject = {
      ...meshPayload,
      meshStudy: Array.from({ length: 8 }, (_, index) => ({
        id: `MSH-0${index + 1}`,
        loadCase: "SIM-01",
        mediumNodes: 10000,
        fineNodes: 20000,
        mediumStress: 80,
        fineStress: 100,
      })),
    }

    expect(run("G-4.3", { mesh: eightBad }).problem).toBe(
      "Refine the mesh: MSH-01, MSH-02, MSH-03, MSH-04, MSH-05 and 3 more."
    )
  })

  it("G-4.4 reports too few rows first, variance above the limit, incomplete rows and follows the limit", () => {
    expect(
      run("G-4.4", { mesh: without(meshPayload, "parity", ["PAR-05"]) })
    ).toEqual({
      found: "4 of 4, largest variance 2.931%",
      problem: "4 of 5 parity checks.",
    })

    expect(
      run("G-4.4", {
        mesh: changed(meshPayload, "parity", "PAR-01", { feaResult: 6.4 }),
      })
    ).toMatchObject({
      problem: "More than 5% apart: PAR-01.",
    })

    // Message percentage follows the project's limit.
    expect(
      run("G-4.4", { limits: { hand_calc_difference_limit: 2 } }).problem
    ).toBe("More than 2% apart: PAR-01, PAR-02, PAR-03, PAR-05.")

    expect(
      run("G-4.4", {
        mesh: changed(meshPayload, "parity", "PAR-04", { feaResult: null }),
      })
    ).toMatchObject({
      problem: "Not complete: PAR-04.",
    })

    // A calculation whose result is 0 never passes G-4.4.
    const zeroCalc: JsonObject = {
      ...meshPayload,
      calculations: tableOf(mathGroups, "calculations").map((row) =>
        row.id === "MM-5"
          ? { ...row, shellRadius: 152.5, drumRadius: 150, runout: 0.5 }
          : row
      ),
      parity: tableOf(meshPayload, "parity").map((row) =>
        row.id === "PAR-04" ? { ...row, calculation: "MM-5", feaResult: 0.1 } : row
      ),
    }

    expect(run("G-4.4", { mesh: zeroCalc }).problem).toBe(
      "Not complete: PAR-04."
    )

    // More than 5 failing rows: names five, then "and 3 more".
    const eightBad: JsonObject = {
      ...meshPayload,
      parity: Array.from({ length: 8 }, (_, index) => ({
        id: `PAR-0${index + 1}`,
        calculation: "MM-3",
        feaResult: 10,
      })),
    }

    expect(run("G-4.4", { mesh: eightBad }).problem).toBe(
      "More than 5% apart: PAR-01, PAR-02, PAR-03, PAR-04, PAR-05 and 3 more."
    )
  })
})

describe("wrong-answer messages", () => {
  it("reports non-whole nodes, fine nodes not greater than medium, and zero/missing calc result", () => {
    const badNodes = changed(meshPayload, "meshStudy", "MSH-01", {
      mediumNodes: 18400.5,
      fineNodes: 42600.2,
    })

    expect(problemsIn(MESH_PARITY, badNodes, workOf())).toEqual([
      {
        field: "meshStudy",
        row: 0,
        column: "mediumNodes",
        message: NOT_WHOLE,
      },
      {
        field: "meshStudy",
        row: 0,
        column: "fineNodes",
        message: NOT_WHOLE,
      },
    ])

    const notFiner = changed(meshPayload, "meshStudy", "MSH-02", {
      mediumNodes: 30000,
      fineNodes: 30000,
    })

    expect(problemsIn(MESH_PARITY, notFiner, workOf())).toEqual([
      {
        field: "meshStudy",
        row: 1,
        column: "fineNodes",
        message: NOT_FINER,
      },
    ])

    // Calculation MM-5 with radial clearance exactly equal to target gives result 0.
    const zeroCalc: JsonObject = {
      ...meshPayload,
      calculations: tableOf(mathGroups, "calculations").map((row) =>
        row.id === "MM-5"
          ? { ...row, shellRadius: 152.5, drumRadius: 150, runout: 0.5 }
          : row
      ),
      parity: tableOf(meshPayload, "parity").map((row) =>
        row.id === "PAR-01" ? { ...row, calculation: "MM-5" } : row
      ),
    }

    expect(problemsIn(MESH_PARITY, zeroCalc, workOf())).toEqual([
      {
        field: "parity",
        row: 0,
        column: "calculation",
        message: NO_CALC_RESULT,
      },
    ])
  })

  it("reports duplicate picks and fewer than 5 rows via typedProblems, and shows no errors on an empty screen", () => {
    const empty: JsonObject = {
      calculations: mathGroups.calculations!,
      meshStudy: Array.from({ length: 5 }, () => ({})),
      parity: Array.from({ length: 5 }, () => ({})),
    }

    expect(typedProblems(MESH_PARITY, empty, meshParity, workOf())).toEqual([])

    const duplicate = changed(meshPayload, "meshStudy", "MSH-02", {
      loadCase: "SIM-01",
    })

    expect(
      typedProblems(MESH_PARITY, duplicate, meshParity, workOf()).filter(
        ({ column, message }) =>
          column === "loadCase" && message.includes("the same Load Case")
      )
    ).toEqual([
      {
        field: "meshStudy",
        row: 0,
        column: "loadCase",
        message: "Mesh MSH-01: the same Load Case as Mesh MSH-02",
      },
      {
        field: "meshStudy",
        row: 1,
        column: "loadCase",
        message: "Mesh MSH-02: the same Load Case as Mesh MSH-01",
      },
    ])

    const tooShort = without(meshPayload, "parity", ["PAR-05"])

    expect(
      typedProblems(MESH_PARITY, tooShort, meshParity, workOf()).find(
        ({ field, row }) => field === "parity" && row === undefined
      )
    ).toEqual({ field: "parity", message: "Add at least 5 rows." })
  })
})

describe("limits, gate metadata, hidden inherited field and usesOf", () => {
  it("defines both new limits with rule Below and At most and range 0.1 to 20", () => {
    expect(limitRules.below).toBe("Below")
    expect(limitOf("mesh_change_limit")).toMatchObject({
      name: "Mesh change limit",
      unit: "%",
      rule: "below",
      startsOn: 5,
      range: { from: 0.1, to: 20 },
    })
    expect(limitOf("hand_calc_difference_limit")).toMatchObject({
      name: "Hand calculation difference limit",
      unit: "%",
      rule: "at_most",
      startsOn: 5,
      range: { from: 0.1, to: 20 },
    })

    for (const key of [
      "mesh_change_limit",
      "hand_calc_difference_limit",
    ] as const) {
      const schema = limitFieldsOf(key)

      for (const good of ["0.1", "2", "5", "20"]) {
        expect(schema.safeParse({ value: good, reason: "Agreed" }).success).toBe(
          true
        )
      }

      for (const bad of ["0", "0.09", "20.1", "25", "-1"]) {
        expect(schema.safeParse({ value: bad, reason: "Agreed" }).success).toBe(
          false
        )
      }
    }
  })

  it("registers valid ID picks, inherited links, usesOf, hidden field omission and complete gate", () => {
    expect(brokenIdPicks([...registeredTools])).toEqual([])
    expect(brokenInheritedLinks([...registeredTools])).toEqual([])
    expect(screensRead(MESH_PARITY)).toEqual([VV_CHARTER])
    expect(usesOf("02D")).toContainEqual({
      screen: MESH_PARITY,
      tool: MATH_GROUPS,
      field: "calculations",
    })

    const shown = toolAsShown(meshParity, { client: false })

    expect(shown.fields.some(({ key }) => key === "calculations")).toBe(false)
    expect(JSON.stringify(sectionsOf(meshParity, meshPayload))).not.toContain(
      "Model ID"
    )

    const gate = gateOf("02D")

    expect(gate.checks.map(({ id }) => id)).toEqual([
      "G-4.1",
      "G-4.2",
      "G-4.3",
      "G-4.4",
      "G-4.5",
      "G-4.6",
    ])
    expect(gate.releases).toEqual([
      {
        id: "REL-01",
        deliverable: "P4.1 ASME V&V 10 Charter & BCs",
        owner: "AN",
      },
      {
        id: "REL-02",
        deliverable: "P4.2 Mesh Convergence & Parity Log",
        owner: "AN",
      },
      {
        id: "REL-03",
        deliverable: "Solved FEA, Modal & Thermal Archive",
        owner: "AN",
      },
      {
        id: "REL-04",
        deliverable: "Hotspot Optimization Dossier",
        owner: "DE / AN",
      },
      {
        id: "REL-05",
        deliverable: "Solver Limitations & CAD Sync Notice to P5",
        owner: "DE / AN",
      },
    ])
    expect(gate.signsFor).toEqual({
      PL: "The phase is complete",
      DE: "Hotspot changes in the CAD, and the loads",
      AN: "Mesh, parity and limits",
    })
  })
})
