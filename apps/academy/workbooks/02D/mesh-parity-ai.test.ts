import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { MESH_PARITY, VV_CHARTER } from "@/lib/tool-id"
import { typedValues } from "@/lib/typed-values"
import { sampleMathGroups } from "@/scripts/db/seed-layout"
import { sampleMeshParity } from "@/scripts/db/seed-mesh-parity"
import { sampleCharter } from "@/scripts/db/seed-simulation"
import { materialOfScreen } from "@/server/ai-check/material"
import { warningCheckSchema } from "@/server/ai-check/schema"
import { askedWarnings, checkedWarnings } from "@/server/ai-check/warnings"
import { practiceHelper } from "@/server/ai/practice"
import { withStarts } from "@/server/limits/read-limits"
import { AT_MOST, OWN, ownCells } from "@/workbooks/02C/equations"

import { meshParity } from "./mesh-parity"
import {
  MESH_TOO_COARSE,
  meshParityAiCheck,
  PARITY_MISMATCH,
} from "./mesh-parity-ai"
import { vvCharter } from "./vv-charter"

const { find } = meshParityAiCheck.warnings!

// Builds Mesh & Parity answers with IDs on rows, calculations from 02C, and load cases from 02D-P4.1.
function makeData(overrides?: {
  meshStudy?: JsonObject[]
  parity?: JsonObject[]
  cases?: JsonObject[]
  limits?: {
    mesh_change_limit?: number | null
    hand_calc_difference_limit?: number | null
  }
}) {
  const calculations = tableOf(sampleMathGroups, "calculations").map(
    (row, index) => ({ ...row, id: `MM-${index + 1}` })
  )

  const cases = (overrides?.cases ?? tableOf(sampleCharter, "cases")).map(
    (row, index) => ({
      ...row,
      id: row.id ?? `SIM-0${index + 1}`,
    })
  )

  const meshStudy = (
    overrides?.meshStudy ?? tableOf(sampleMeshParity, "meshStudy")
  ).map((row, index) => ({
    ...row,
    id: row.id ?? `MSH-0${index + 1}`,
  }))

  const parity = (overrides?.parity ?? tableOf(sampleMeshParity, "parity")).map(
    (row, index) => ({
      ...row,
      id: row.id ?? `PAR-0${index + 1}`,
    })
  )

  const values: JsonObject = {
    calculations,
    meshStudy,
    parity,
    meshCanvas: { elements: [{ type: "rectangle", text: "SECRET DRAWING" }] },
  }

  const around: Around = {
    limits: withStarts({
      mesh_change_limit: 5,
      hand_calc_difference_limit: 5,
      ...overrides?.limits,
    }),
    records: {
      [VV_CHARTER]: {
        solver: "SHOULD NOT BE SENT SOLVER",
        materials: [{ id: "VVM-01", name: "SHOULD NOT BE SENT MATERIAL" }],
        cases,
      },
    },
  }

  return { values, around }
}

// All that a check sends.
function sentFor({ values, around }: ReturnType<typeof makeData>) {
  const material = materialOfScreen({
    screen: { tool: meshParity, values },
    otherScreens: {
      [VV_CHARTER]: { tool: vvCharter, values: around.records[VV_CHARTER]! },
    },
    rule: meshParityAiCheck,
    around,
  })!

  const warnings = find({ values, around })

  const asked = askedWarnings(warnings, {
    kinds: screenAiCheckOf(MESH_PARITY)!.kinds,
    material,
    values,
    tool: meshParity,
  })

  return { warnings, asked, text: `${material.text}\n\n${asked.text}` }
}

describe("02D-P4.2 Mesh & Parity warnings (every example from the spec)", () => {
  it("flags MSH-05 when medium 118.2 and fine 128 (7.656%) and not at fine 121 (2.314%)", () => {
    const passing = makeData()
    expect(find(passing)).toEqual([])

    const failing = makeData({
      meshStudy: tableOf(sampleMeshParity, "meshStudy").map((row, i) =>
        i === 4 ? { ...row, fineStress: 128 } : row
      ),
    })

    expect(find(failing)).toEqual([
      {
        kind: MESH_TOO_COARSE,
        place: {
          type: "rowCell",
          field: "meshStudy",
          rowId: "MSH-05",
          column: "fineStress",
        },
        key: "MSH-05",
        sentence: "MSH-05 changes by 7.656%. The limit is below 5%.",
      },
    ])

    // Fine 127 -> 6.929%.
    const fine127 = makeData({
      meshStudy: tableOf(sampleMeshParity, "meshStudy").map((row, i) =>
        i === 4 ? { ...row, fineStress: 127 } : row
      ),
    })

    expect(find(fine127)[0]?.sentence).toBe(
      "MSH-05 changes by 6.929%. The limit is below 5%."
    )
  })

  it("flags exactly 5% between meshes (must be strictly below 5%)", () => {
    const exact5 = makeData({
      meshStudy: tableOf(sampleMeshParity, "meshStudy").map((row, i) =>
        i === 0 ? { ...row, mediumStress: 95, fineStress: 100 } : row
      ),
    })

    expect(find(exact5)).toEqual([
      {
        kind: MESH_TOO_COARSE,
        place: {
          type: "rowCell",
          field: "meshStudy",
          rowId: "MSH-01",
          column: "fineStress",
        },
        key: "MSH-01",
        sentence: "MSH-01 changes by 5%. The limit is below 5%.",
      },
    ])
  })

  it("flags PAR-02 when MM-6 simulation is 0.24 (13.302%), not at 0.217 (2.444%)", () => {
    const failing = makeData({
      parity: tableOf(sampleMeshParity, "parity").map((row, i) =>
        i === 1 ? { ...row, feaResult: 0.24 } : row
      ),
    })

    expect(find(failing)).toEqual([
      {
        kind: PARITY_MISMATCH,
        place: {
          type: "rowCell",
          field: "parity",
          rowId: "PAR-02",
          column: "feaResult",
        },
        key: "PAR-02",
        sentence: "PAR-02 is 13.302% from MM-6. The limit is 5%.",
      },
    ])
  })

  it("allows exactly 5% from a hand calculation, and nothing above it", () => {
    const { values, around } = makeData()

    const sentencesAt = (feaResult: number) =>
      find({
        values: {
          ...values,
          calculations: [
            {
              id: "MM-1",
              purpose: "Frame load",
              equation: OWN,
              [ownCells.equation]: "F = m·g",
              [ownCells.result]: 100,
              [ownCells.unit]: "N",
              [ownCells.check]: AT_MOST,
              limit: 200,
            },
          ],
          parity: [{ id: "PAR-01", calculation: "MM-1", feaResult }],
        },
        around,
      }).map(({ sentence }) => sentence)

    expect(sentencesAt(105)).toEqual([])
    expect(sentencesAt(105.01)).toEqual([
      "PAR-01 is 5.01% from MM-1. The limit is 5%.",
    ])
  })

  it("still finds the calculations once somebody types, which the form does not hold", () => {
    const { values, around } = makeData({
      parity: tableOf(sampleMeshParity, "parity").map((row, i) =>
        i === 1 ? { ...row, feaResult: 0.24 } : row
      ),
    })

    const typed = { ...values }
    delete typed.calculations

    // The page gets the fields that are shown.
    const onPage = {
      fields: meshParity.fields.filter(({ hidden }) => !hidden),
    }

    expect(
      find({ values: typedValues(onPage, values, typed), around }).map(
        ({ sentence }) => sentence
      )
    ).toEqual(["PAR-02 is 13.302% from MM-6. The limit is 5%."])
  })

  it("gives no warning for an unfinished row", () => {
    const unfinished = makeData({
      meshStudy: [
        // Missing fineStress
        {
          loadCase: "SIM-01",
          mediumNodes: 10000,
          fineNodes: 20000,
          mediumStress: 40,
        },
        // fineNodes <= mediumNodes (invalid / incomplete)
        {
          loadCase: "SIM-02",
          mediumNodes: 20000,
          fineNodes: 15000,
          mediumStress: 40,
          fineStress: 100,
        },
      ],
      parity: [
        // Missing feaResult
        { calculation: "MM-6" },
      ],
    })

    expect(find(unfinished)).toEqual([])
  })
})

describe("02D-P4.2 material sent to AI and practice helper", () => {
  it("sends mesh studies, parity rows, worked results, limits, calculations and load cases — never people, project, workspace, drawings or comments", () => {
    const data = makeData({
      meshStudy: tableOf(sampleMeshParity, "meshStudy").map((row, i) =>
        i === 4 ? { ...row, fineStress: 128 } : row
      ),
      parity: tableOf(sampleMeshParity, "parity").map((row, i) =>
        i === 1 ? { ...row, feaResult: 0.24 } : row
      ),
    })

    const { text } = sentFor(data)

    expect(text).toContain(MESH_PARITY)
    expect(text).toContain("MSH-05")
    expect(text).toContain("7.656%")
    expect(text).toContain("PAR-02")
    expect(text).toContain("13.302%")
    expect(text).toContain("Below 5%")
    expect(text).toContain("At most 5%")
    expect(text).toContain("MM-6")
    expect(text).toContain("Frame beam mid-span deflection")
    expect(text).toContain("Beam deflection at mid-span")
    expect(text).toContain("SIM-04")
    expect(text).toContain("Base Frame Weldment")
    expect(text).toContain("4x neoprene foot pads")

    // Must never send solver, materials, drawings, project/workspace/people names.
    expect(text).not.toContain("SHOULD NOT BE SENT")
    expect(text).not.toContain("SECRET DRAWING")
    expect(text).not.toContain("Efua")
    expect(text).not.toContain("Mesh Studio")
  })

  it("sends the equation a team wrote itself, in place of the choice Own equation", () => {
    const { values, around } = makeData()

    const own = tableOf(values, "calculations").map((row, i) =>
      i === 0
        ? { ...row, equation: OWN, ownEquation: "Two belts share P" }
        : row
    )

    const { text } = sentFor({
      values: { ...values, calculations: own },
      around,
    })

    expect(text).toContain("[Equation] Two belts share P")
    expect(text).not.toContain(OWN)
  })

  it("produces practice advice for each warning and passes all checks", async () => {
    const data = makeData({
      meshStudy: tableOf(sampleMeshParity, "meshStudy").map((row, i) =>
        i === 4 ? { ...row, fineStress: 128 } : row
      ),
      parity: tableOf(sampleMeshParity, "parity").map((row, i) =>
        i === 1 ? { ...row, feaResult: 0.24 } : row
      ),
    })

    const { warnings, asked, text } = sentFor(data)

    const { answer } = await practiceHelper.ask({
      instructions: "",
      text,
      schema: warningCheckSchema,
    })

    const checked = checkedWarnings(answer.advice, {
      warnings,
      asked,
      values: data.values,
      tool: meshParity,
    })

    expect(
      checked.map(({ warningKey, advice }) => [warningKey, advice])
    ).toEqual([
      ["MSH-05", "Practice advice: look at MSH-05 again."],
      ["PAR-02", "Practice advice: look at PAR-02 again."],
    ])
  })
})
