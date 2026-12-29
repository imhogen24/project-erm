import { z } from "zod"

import type {
  AlsoSent,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
} from "@/lib/ai-check"
import { factorText } from "@/lib/calculations"
import {
  drivingFrequenciesIn,
  nearDrivingFrequency,
} from "@/lib/driving-frequencies"
import { tableOf } from "@/lib/gate"
import { limitOf, NOT_SET, rounded, withUnit } from "@/lib/project-limits"
import {
  caseResultsOf,
  hotspotsOf,
  type SimulationWork,
} from "@/lib/simulation"
import { FEA_RESULTS, VV_CHARTER } from "@/lib/tool-id"

import { FAIL, NOTHING, PASS } from "./lists"
import {
  hotspotsTable,
  loadCasesTable,
  materialsTable,
  resultsTable,
} from "./tables"

// AI-04 fault-warning critic rules for P4.3 FEA Results & Opt (02D-P4.3).
// Pure functions: calls caseResultsOf and hotspotsOf (G-4.5 and G-4.6) so warnings
// always agree with the phase checks, and checks first modes against driving frequencies.

export const WEAK_SAFETY_FACTOR = "weak_safety_factor"

export const BENDS_TOO_FAR = "bends_too_far"

export const FIRST_MODE_TOO_LOW = "first_mode_too_low"

export const NEAR_DRIVING_FREQUENCY = "near_driving_frequency"

export const OPEN_HOTSPOT = "open_hotspot"

const factorLimitMeta = limitOf("min_safety_factor")

const modeLimitMeta = limitOf("min_first_mode")

const asTyped = (value: number) => String(rounded(value))

const workOf = ({ values, around }: ScreenAnswers): SimulationWork => ({
  limits: around.limits,
  records: { ...around.records, [FEA_RESULTS]: values },
})

const text = z.string().catch("")

function reasonKindAndColumn(reason: string) {
  if (reason.includes(" has a safety factor of ")) {
    return { kind: WEAK_SAFETY_FACTOR, column: "stress" } as const
  }

  if (reason.includes(" bends ")) {
    return { kind: BENDS_TOO_FAR, column: "deflection" } as const
  }

  return { kind: FIRST_MODE_TOO_LOW, column: "mode" } as const
}

function feaResultsWarnings(input: ScreenAnswers): ScreenWarning[] {
  const work = workOf(input)
  const warnings: ScreenWarning[] = []
  const cases = caseResultsOf(work)

  const appliedById = new Map(
    tableOf(work.records[VV_CHARTER], loadCasesTable.key).map((row) => [
      text.parse(row.id).trim(),
      text.parse(row.applied),
    ])
  )

  for (const item of cases) {
    if (item.id === "") {
      continue
    }

    for (const reason of item.reasons) {
      const { kind, column } = reasonKindAndColumn(reason)

      warnings.push({
        kind,
        place: {
          type: "rowCell",
          field: resultsTable.key,
          rowId: item.id,
          column,
        },
        key: item.id,
        sentence: `${reason}.`,
      })
    }

    if (item.vibrates && item.mode !== undefined) {
      const applied = appliedById.get(item.id) ?? ""
      const near = nearDrivingFrequency(item.mode, drivingFrequenciesIn(applied))

      if (near) {
        const targetText =
          near.multiple === 2
            ? `2 × ${asTyped(near.frequency)} Hz`
            : `${asTyped(near.frequency)} Hz`

        warnings.push({
          kind: NEAR_DRIVING_FREQUENCY,
          place: {
            type: "rowCell",
            field: resultsTable.key,
            rowId: item.id,
            column: "mode",
          },
          key: item.id,
          sentence: `${item.id} has a first mode of ${asTyped(item.mode)} Hz, near ${targetText}.`,
        })
      }
    }
  }

  const validCaseIds = new Set(cases.map(({ id }) => id).filter(Boolean))

  for (const hotspot of hotspotsOf(work)) {
    const isFinished =
      hotspot.id !== "" &&
      hotspot.loadCase !== "" &&
      validCaseIds.has(hotspot.loadCase) &&
      hotspot.hotspot !== "" &&
      hotspot.change !== "" &&
      hotspot.factorBefore !== undefined &&
      hotspot.owners.length > 0 &&
      hotspot.status !== ""

    if (isFinished && !hotspot.isClosed) {
      warnings.push({
        kind: OPEN_HOTSPOT,
        place: {
          type: "rowCell",
          field: hotspotsTable.key,
          rowId: hotspot.id,
          column: "status",
        },
        key: hotspot.id,
        sentence: `${hotspot.id} is not closed.`,
      })
    }
  }

  return warnings
}

function feaResultsAlsoSent(input: ScreenAnswers): AlsoSent {
  const work = workOf(input)
  const { min_safety_factor, min_first_mode } = input.around.limits

  return {
    results: [
      {
        title: resultsTable.label,
        rows: caseResultsOf(work).flatMap((item) =>
          item.id === ""
            ? []
            : [
                {
                  heading: item.id,
                  entries: [
                    {
                      label: "Target Part / Sub-Assembly",
                      value: item.part || NOTHING,
                    },
                    {
                      label: "Yield Sy (MPa)",
                      value:
                        item.yield === undefined ? NOTHING : asTyped(item.yield),
                    },
                    {
                      label: "Actual FoS",
                      value:
                        item.factor === undefined
                          ? NOTHING
                          : factorText(item.factor),
                    },
                    {
                      label: "Allowed Defl (mm)",
                      value:
                        item.allowedDeflection === undefined
                          ? NOTHING
                          : asTyped(item.allowedDeflection),
                    },
                    {
                      label: "Result",
                      value:
                        item.passed === undefined
                          ? NOTHING
                          : item.passed
                            ? PASS
                            : FAIL,
                    },
                  ],
                },
              ]
        ),
      },
      {
        title: hotspotsTable.label,
        rows: hotspotsOf(work).flatMap((hotspot) =>
          hotspot.id === ""
            ? []
            : [
                {
                  heading: hotspot.id,
                  entries: [
                    {
                      label: "Post-Mod FoS",
                      value:
                        hotspot.factorAfter === undefined
                          ? NOTHING
                          : factorText(hotspot.factorAfter),
                    },
                    {
                      label: "Post Mode (Hz)",
                      value:
                        hotspot.modeAfter === undefined
                          ? NOTHING
                          : asTyped(hotspot.modeAfter),
                    },
                  ],
                },
              ]
        ),
      },
    ],
    limits: [
      {
        label: "Minimum safety factor",
        value:
          min_safety_factor === null
            ? NOT_SET
            : withUnit(factorLimitMeta, min_safety_factor),
      },
      {
        label: "Minimum first natural frequency",
        value:
          min_first_mode === null
            ? NOT_SET
            : withUnit(modeLimitMeta, min_first_mode),
      },
    ],
  }
}

export const feaResultsKinds = {
  [WEAK_SAFETY_FACTOR]: {
    name: "Weak safety factor",
    fallback: "Add thickness or a rib where the stress is highest.",
    noteOnly: true,
  },
  [BENDS_TOO_FAR]: {
    name: "Bends too far",
    fallback: "Add stiffness between the supports.",
    noteOnly: true,
  },
  [FIRST_MODE_TOO_LOW]: {
    name: "First mode too low",
    fallback: "Make it stiffer or lighter, or add a mount.",
    noteOnly: true,
  },
  [NEAR_DRIVING_FREQUENCY]: {
    name: "Near a driving frequency",
    fallback:
      "Move the mode away: change the stiffness or the mounts, and run it again.",
    noteOnly: true,
  },
  [OPEN_HOTSPOT]: {
    name: "Open hotspot",
    fallback: "Run the case again with the change in the model.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const feaResultsAiCheck: ScreenAiCheck = {
  toolId: FEA_RESULTS,
  tables: {
    [resultsTable.key]: {
      sent: ["id", "stress", "deflection", "mode"],
      editable: [],
    },
    [hotspotsTable.key]: {
      sent: ["id", "loadCase", "hotspot", "change", "factorBefore", "status"],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: VV_CHARTER,
      tables: {
        [materialsTable.key]: [
          "id",
          "name",
          "parts",
          "elastic",
          "poisson",
          "yield",
          "targetFactor",
        ],
        [loadCasesTable.key]: [
          "id",
          "part",
          "material",
          "methods",
          "loads",
          "applied",
          "conditions",
          "maxDeflection",
        ],
      },
    },
  ],
  alsoSent: feaResultsAlsoSent,
  kinds: [],
  instructions:
    "For each warning listed in <warnings>, give one practical piece of engineering advice from the part, material, load case and boundary conditions in context. Never propose changing any cell.",
  warnings: {
    sentText:
      "The simulation results, hotspots (without Owner), worked results, project limits, materials and load cases are sent to Anthropic, an AI service.",
    find: feaResultsWarnings,
  },
}
