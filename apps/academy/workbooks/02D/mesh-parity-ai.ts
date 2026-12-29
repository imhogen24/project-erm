import { calculationsOf, factorText, resultText } from "@/lib/calculations"
import { textOf } from "@/lib/cell-values"
import { equationNamesOf } from "@/lib/equation-names"
import { tableOf } from "@/lib/gate"
import {
  meshStates,
  parityStates,
  percentText,
  type MeshParityWork,
} from "@/lib/mesh-parity"
import { limitOf, NOT_SET, withUnit } from "@/lib/project-limits"
import type {
  MaterialRow,
  ScreenAiRules,
  ScreenMaterial,
  ScreenWarning,
  ScreenWarningsInput,
} from "@/lib/screen-ai/types"
import { MESH_PARITY, VV_CHARTER } from "@/lib/tool-id"

import { INVESTIGATE, NOTHING, PASS, REFINE_MESH } from "./lists"
import { meshStudyTable, parityTable } from "./mesh-tables"
import { loadCasesTable } from "./tables"

// AI-04 fault-warning critic rules for P4.2 Mesh & Parity (02D-P4.2).
// Pure functions: calls the same meshStates and parityStates functions as gate G-4.3
// and G-4.4 so warnings always agree with the phase checks.

export const MESH_TOO_COARSE = "mesh_too_coarse"

export const PARITY_MISMATCH = "parity_mismatch"

const meshLimitMeta = limitOf("mesh_change_limit")

const parityLimitMeta = limitOf("hand_calc_difference_limit")

const workOf = ({ values, around }: ScreenWarningsInput): MeshParityWork => ({
  limits: around.limits,
  records: { ...around.records, [MESH_PARITY]: values },
})

function meshParityWarnings(input: ScreenWarningsInput): ScreenWarning[] {
  const work = workOf(input)
  const { limits } = input.around
  const warnings: ScreenWarning[] = []

  if (limits.mesh_change_limit !== null) {
    const limitWords = withUnit(meshLimitMeta, limits.mesh_change_limit)

    for (const row of meshStates(work)) {
      if (row.isComplete && row.passed === false && row.delta !== undefined) {
        warnings.push({
          kind: MESH_TOO_COARSE,
          place: {
            type: "rowCell",
            field: meshStudyTable.key,
            rowId: row.id,
            column: "fineStress",
          },
          key: row.id,
          sentence: `${row.id} changes by ${percentText(row.delta)}. The limit is below ${limitWords}.`,
        })
      }
    }
  }

  if (limits.hand_calc_difference_limit !== null) {
    const limitWords = withUnit(
      parityLimitMeta,
      limits.hand_calc_difference_limit
    )

    for (const row of parityStates(work)) {
      if (
        row.isComplete &&
        row.passed === false &&
        row.variance !== undefined
      ) {
        warnings.push({
          kind: PARITY_MISMATCH,
          place: {
            type: "rowCell",
            field: parityTable.key,
            rowId: row.id,
            column: "feaResult",
          },
          key: row.id,
          sentence: `${row.id} is ${percentText(row.variance)} from ${row.calculation}. The limit is ${limitWords}.`,
        })
      }
    }
  }

  return warnings
}

function meshParityMaterial(input: ScreenWarningsInput): ScreenMaterial {
  const { values, around } = input
  const work = workOf(input)
  const meshes = meshStates(work)
  const parities = parityStates(work)
  const calculations = calculationsOf(values)
  const equations = equationNamesOf(values)
  const loadCases = tableOf(around.records[VV_CHARTER], loadCasesTable.key)

  const meshRows: MaterialRow[] = meshes.map((row) => ({
    heading: row.id || "Mesh row",
    studentCells: [
      { label: "Mesh ID", value: row.id },
      { label: "Load Case", value: row.loadCase },
      {
        label: "Medium Nodes",
        value: row.mediumNodes === undefined ? "" : String(row.mediumNodes),
      },
      {
        label: "Fine Nodes",
        value: row.fineNodes === undefined ? "" : String(row.fineNodes),
      },
      {
        label: "Med Stress (MPa)",
        value: row.mediumStress === undefined ? "" : String(row.mediumStress),
      },
      {
        label: "Fine Stress (MPa)",
        value: row.fineStress === undefined ? "" : String(row.fineStress),
      },
    ],
    results: [
      {
        label: "Delta (%)",
        value: row.delta === undefined ? NOTHING : percentText(row.delta),
      },
      {
        label: "Result",
        value:
          row.passed === undefined ? NOTHING : row.passed ? PASS : REFINE_MESH,
      },
    ],
  }))

  const parityRows: MaterialRow[] = parities.map((row) => ({
    heading: row.id || "Parity row",
    studentCells: [
      { label: "Parity ID", value: row.id },
      { label: "Hand Calculation", value: row.calculation },
      {
        label: "FEA Result",
        value: row.feaResult === undefined ? "" : String(row.feaResult),
      },
    ],
    results: [
      { label: "Unit", value: row.unit || NOTHING },
      {
        label: "Hand Result",
        value:
          row.handResult === undefined
            ? NOTHING
            : row.isFactor
              ? factorText(row.handResult)
              : resultText(row.handResult),
      },
      {
        label: "Variance (%)",
        value: row.variance === undefined ? NOTHING : percentText(row.variance),
      },
      {
        label: "Result",
        value:
          row.passed === undefined ? NOTHING : row.passed ? PASS : INVESTIGATE,
      },
    ],
  }))

  const calculationRows: MaterialRow[] = calculations.map((calc, index) => {
    const shownResult =
      calc.result === undefined
        ? NOTHING
        : `${calc.isFactor ? factorText(calc.result) : resultText(calc.result)} ${calc.unit}`.trim()

    return {
      heading: calc.id || "Calculation",
      studentCells: [
        { label: "ID", value: calc.id },
        { label: "Purpose", value: calc.purpose },
        { label: "Equation", value: equations[index] },
      ],
      results: [{ label: "Result", value: shownResult }],
    }
  })

  const loadCaseRows: MaterialRow[] = loadCases.map((row) => {
    const id = textOf(row.id)

    return {
      heading: id || "Load case",
      studentCells: [
        { label: "ID", value: id },
        { label: "Target Part / Sub-Assembly", value: textOf(row.part) },
        { label: "Analysis Method", value: textOf(row.methods) },
        { label: "Applied Load / Excitation", value: textOf(row.applied) },
        {
          label: "Boundary Conditions (Fixed / Contact)",
          value: textOf(row.conditions),
        },
      ],
    }
  })

  const { mesh_change_limit, hand_calc_difference_limit } = around.limits

  return {
    sections: [
      { title: "Mesh convergence study", rows: meshRows },
      { title: "Hand calculation against FEA", rows: parityRows },
      { title: "Calculations (from P3)", rows: calculationRows },
      { title: "Load cases (from P4.1)", rows: loadCaseRows },
    ],
    limits: [
      {
        label: "Mesh change limit",
        value:
          mesh_change_limit === null
            ? NOT_SET
            : `Below ${withUnit(meshLimitMeta, mesh_change_limit)}`,
      },
      {
        label: "Hand calculation difference limit",
        value:
          hand_calc_difference_limit === null
            ? NOT_SET
            : `At most ${withUnit(parityLimitMeta, hand_calc_difference_limit)}`,
      },
    ],
  }
}

export const meshParityAiRules: ScreenAiRules = {
  toolId: MESH_PARITY,
  sentText:
    "The mesh studies, parity rows, worked results, project limits, calculations and load cases are sent to Anthropic, an AI service.",
  instructions:
    "For mesh convergence warnings, suggest where to refine the mesh based on the load case geometry and boundary conditions. For hand-calculation parity warnings, point to concrete differences between the simulation boundary conditions or loads and the hand calculation's equation.",
  warningKinds: [
    {
      id: MESH_TOO_COARSE,
      name: "Mesh too coarse",
      advice:
        "Refine the mesh where the stress is highest, and run both meshes again.",
    },
    {
      id: PARITY_MISMATCH,
      name: "Does not agree with the hand calculation",
      advice:
        "Compare the supports, the load and the units of the simulation with those of the calculation.",
    },
  ],
  askNotes: false,
  warnings: meshParityWarnings,
  material: meshParityMaterial,
}
