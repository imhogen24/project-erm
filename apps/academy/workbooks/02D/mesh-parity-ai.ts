import type {
  AlsoSent,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
} from "@/lib/ai-check"
import { calculationsOf, factorText, resultText } from "@/lib/calculations"
import { equationNamesOf } from "@/lib/equation-names"
import {
  meshStates,
  parityStates,
  percentText,
  type MeshParityWork,
} from "@/lib/mesh-parity"
import { limitOf, NOT_SET, withUnit } from "@/lib/project-limits"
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

const workOf = ({ values, around }: ScreenAnswers): MeshParityWork => ({
  limits: around.limits,
  records: { ...around.records, [MESH_PARITY]: values },
})

function meshParityWarnings(input: ScreenAnswers): ScreenWarning[] {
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

const resultOf = (passed: boolean | undefined, failed: string) =>
  passed === undefined ? NOTHING : passed ? PASS : failed

function meshParityAlsoSent(input: ScreenAnswers): AlsoSent {
  const work = workOf(input)
  const equations = equationNamesOf(input.values)
  const { mesh_change_limit, hand_calc_difference_limit } = input.around.limits

  return {
    results: [
      {
        title: meshStudyTable.label,
        rows: meshStates(work).map(({ id, delta, passed }) => ({
          heading: id,
          entries: [
            {
              label: "Delta (%)",
              value: delta === undefined ? NOTHING : percentText(delta),
            },
            { label: "Result", value: resultOf(passed, REFINE_MESH) },
          ],
        })),
      },
      {
        title: parityTable.label,
        rows: parityStates(work).map(
          ({ id, unit, handResult, isFactor, variance, passed }) => ({
            heading: id,
            entries: [
              { label: "Unit", value: unit || NOTHING },
              {
                label: "Hand Result",
                value:
                  handResult === undefined
                    ? NOTHING
                    : isFactor
                      ? factorText(handResult)
                      : resultText(handResult),
              },
              {
                label: "Variance (%)",
                value: variance === undefined ? NOTHING : percentText(variance),
              },
              { label: "Result", value: resultOf(passed, INVESTIGATE) },
            ],
          })
        ),
      },
      {
        // From the third phase, and on no table of this screen.
        title: "Hand calculations",
        rows: calculationsOf(input.values).map(
          ({ id, purpose, result, isFactor, unit }, index) => ({
            heading: id,
            entries: [
              { label: "Purpose", value: purpose },
              { label: "Equation", value: equations[index] },
              {
                label: "Result",
                value:
                  result === undefined
                    ? NOTHING
                    : `${isFactor ? factorText(result) : resultText(result)} ${unit}`,
              },
            ],
          })
        ),
      },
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

export const meshParityKinds = {
  [MESH_TOO_COARSE]: {
    name: "Mesh too coarse",
    fallback:
      "Refine the mesh where the stress is highest, and run both meshes again.",
    noteOnly: true,
  },
  [PARITY_MISMATCH]: {
    name: "Does not agree with the hand calculation",
    fallback:
      "Compare the supports, the load and the units of the simulation with those of the calculation.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const meshParityAiCheck: ScreenAiCheck = {
  toolId: MESH_PARITY,
  tables: {
    [meshStudyTable.key]: {
      sent: [
        "id",
        "loadCase",
        "mediumNodes",
        "fineNodes",
        "mediumStress",
        "fineStress",
      ],
      editable: [],
    },
    [parityTable.key]: {
      sent: ["id", "calculation", "feaResult"],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: VV_CHARTER,
      tables: {
        [loadCasesTable.key]: [
          "id",
          "part",
          "methods",
          "applied",
          "conditions",
        ],
      },
    },
  ],
  alsoSent: meshParityAlsoSent,
  // The app finds what fails here. The AI looks for nothing of its own.
  kinds: [],
  instructions:
    "For a mesh that is too coarse, say where to refine it, from the part, the load and the boundary conditions of its load case. For a row that does not agree with its hand calculation, point to a difference between the boundary conditions or loads of the simulation and the equation of the calculation.",
  warnings: {
    sentText:
      "The mesh studies, parity rows, worked results, project limits, calculations and load cases are sent to Anthropic, an AI service.",
    find: meshParityWarnings,
  },
}
