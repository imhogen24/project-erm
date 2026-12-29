import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import type { Around } from "@/lib/live-values"
import { buildScreenMaterial } from "@/server/screen-ai/material"
import { checkedScreenAnswer } from "@/server/screen-ai/checks"
import { tableOf } from "@/lib/gate"
import { AT_MOST, OWN, ownCells } from "@/workbooks/02C/equations"
import { typedValues } from "@/lib/screen-ai/typed-values"
import { MESH_PARITY, VV_CHARTER } from "@/lib/tool-id"
import { sampleMathGroups } from "@/scripts/db/seed-layout"
import { sampleMeshParity } from "@/scripts/db/seed-mesh-parity"
import { sampleCharter } from "@/scripts/db/seed-simulation"
import { practiceHelper } from "@/server/ai/practice"
import { withStarts } from "@/server/limits/read-limits"
import { screenAiAnswerSchema } from "@/server/screen-ai/schema"

import { meshParity } from "./mesh-parity"
import {
  MESH_TOO_COARSE,
  meshParityAiRules,
  PARITY_MISMATCH,
} from "./mesh-parity-ai"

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

describe("02D-P4.2 Mesh & Parity warnings (every example from the spec)", () => {
  it("flags MSH-05 when medium 118.2 and fine 128 (7.656%) and not at fine 121 (2.314%)", () => {
    const passing = makeData()
    expect(meshParityAiRules.warnings(passing)).toEqual([])

    const failing = makeData({
      meshStudy: tableOf(sampleMeshParity, "meshStudy").map((row, i) =>
        i === 4 ? { ...row, fineStress: 128 } : row
      ),
    })

    expect(meshParityAiRules.warnings(failing)).toEqual([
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

    expect(meshParityAiRules.warnings(fine127)[0]?.sentence).toBe(
      "MSH-05 changes by 6.929%. The limit is below 5%."
    )
  })

  it("flags exactly 5% between meshes (must be strictly below 5%)", () => {
    const exact5 = makeData({
      meshStudy: tableOf(sampleMeshParity, "meshStudy").map((row, i) =>
        i === 0 ? { ...row, mediumStress: 95, fineStress: 100 } : row
      ),
    })

    expect(meshParityAiRules.warnings(exact5)).toEqual([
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

    expect(meshParityAiRules.warnings(failing)).toEqual([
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
      meshParityAiRules
        .warnings({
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
        })
        .map(({ sentence }) => sentence)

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
      meshParityAiRules
        .warnings({ values: typedValues(onPage, values, typed), around })
        .map(({ sentence }) => sentence)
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

    expect(meshParityAiRules.warnings(unfinished)).toEqual([])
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

    const warnings = meshParityAiRules.warnings(data)

    const material = buildScreenMaterial({
      rules: meshParityAiRules,
      tool: meshParity,
      values: data.values,
      around: data.around,
      warnings,
    })

    expect(material.text).toContain(MESH_PARITY)
    expect(material.text).toContain("MSH-05")
    expect(material.text).toContain("7.656%")
    expect(material.text).toContain("PAR-02")
    expect(material.text).toContain("13.302%")
    expect(material.text).toContain("Below 5%")
    expect(material.text).toContain("At most 5%")
    expect(material.text).toContain("MM-6")
    expect(material.text).toContain("Frame beam mid-span deflection")
    expect(material.text).toContain("Beam deflection at mid-span")
    expect(material.text).toContain("SIM-04")
    expect(material.text).toContain("Base Frame Weldment")
    expect(material.text).toContain("4x neoprene foot pads")

    // Must never send solver, materials, drawings, project/workspace/people names.
    expect(material.text).not.toContain("SHOULD NOT BE SENT")
    expect(material.text).not.toContain("SECRET DRAWING")
    expect(material.text).not.toContain("Efua")
    expect(material.text).not.toContain("Mesh Studio")
  })

  it("sends the equation a team wrote itself, in place of the choice Own equation", () => {
    const { values, around } = makeData()

    const own = tableOf(values, "calculations").map((row, i) =>
      i === 0
        ? { ...row, equation: OWN, ownEquation: "Two belts share P" }
        : row
    )

    const sent = meshParityAiRules.material({
      values: { ...values, calculations: own },
      around,
    })

    const [first] = sent.sections.find(({ title }) =>
      title.startsWith("Calculations")
    )!.rows

    expect(first?.studentCells).toContainEqual({
      label: "Equation",
      value: "Two belts share P",
    })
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

    const warnings = meshParityAiRules.warnings(data)

    const material = buildScreenMaterial({
      rules: meshParityAiRules,
      tool: meshParity,
      values: data.values,
      around: data.around,
      warnings,
    })

    const { answer } = await practiceHelper.ask({
      instructions: "",
      text: material.text,
      schema: screenAiAnswerSchema,
    })

    const checked = checkedScreenAnswer(answer, {
      rules: meshParityAiRules,
      material,
      allCurrentWarnings: warnings,
      activeWarnings: warnings,
      values: data.values,
      around: data.around,
      tool: meshParity,
      earlier: [],
    })

    expect(checked.warnings.map((w) => [w.warningKey, w.advice])).toEqual([
      ["MSH-05", "Practice advice: look at MSH-05 again."],
      ["PAR-02", "Practice advice: look at PAR-02 again."],
    ])
    expect(checked.notes).toEqual([])
  })
})
