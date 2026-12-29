import type {
  AlsoSent,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
  SentRow,
} from "@/lib/ai-check"
import { designLoadsAlsoSent, namedIdsIn } from "@/lib/ai-load-helpers"
import {
  calculationsOf,
  factorText,
  passes,
  resultText,
} from "@/lib/calculations"
import { designLoadOf } from "@/lib/design-loads"
import { limitOf, NOT_SET, rounded, withUnit } from "@/lib/project-limits"
import { CONSTR_REQS, MATH_GROUPS } from "@/lib/tool-id"

import { inputCells, ownCells, SAFETY_FACTOR } from "./equations"
import { whyNot } from "./gate"
import { FAIL, NOTHING, PASS } from "./lists"

// AI-04 rules for P5a.3-4 Math & Constr Groups (02C-P5a.3-4).
// Pure functions: calls calculationsOf, passes and whyNot (G-3.4) so warnings always
// agree with the phase check. Never changes any cell.

export const WEAK_SAFETY_FACTOR = "weak_safety_factor"

export const OUTSIDE_ITS_LIMIT = "outside_its_limit"

export const LOAD_LEFT_OUT = "load_left_out"

export const NUMBERS_DO_NOT_AGREE = "numbers_do_not_agree"

const inputKeys = inputCells.map(({ key }) => key)

const inputKeySet = new Set<string>(inputKeys)

const factorLimitMeta = limitOf("min_safety_factor")

const numericCell = (raw: string | undefined): number | undefined => {
  if (raw === undefined || raw.trim() === "") {
    return undefined
  }

  const parsed = Number(raw)

  return Number.isFinite(parsed) ? parsed : undefined
}

const designLoadFromSent = (row: SentRow): number | undefined => {
  const nominal = numericCell(row.cells.nominal)
  const factor = numericCell(row.cells.factor)

  return nominal === undefined || factor === undefined
    ? undefined
    : designLoadOf({ nominal, factor })
}

export const mathGroupsKinds = {
  [WEAK_SAFETY_FACTOR]: {
    name: "Weak safety factor",
    fallback: "Lower the load, or make the part stronger or wider.",
    noteOnly: true,
  },
  [OUTSIDE_ITS_LIMIT]: {
    name: "Outside its limit",
    fallback:
      "Check the inputs first. Then change the size that counts most in the equation.",
    noteOnly: true,
  },
  [LOAD_LEFT_OUT]: {
    name: "Load left out",
    fallback: "Use the design load, with its factor.",
    noteOnly: true,
  },
  [NUMBERS_DO_NOT_AGREE]: {
    name: "Numbers do not agree",
    fallback: "These two describe the same part with different numbers.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

function mathGroupsWarnings({ values, around }: ScreenAnswers): ScreenWarning[] {
  const minimum = around.limits.min_safety_factor
  const warnings: ScreenWarning[] = []

  for (const calc of calculationsOf(values)) {
    if (calc.id === "") {
      continue
    }

    const passed = passes(calc, minimum)

    if (passed !== false) {
      continue
    }

    const why = whyNot(calc, minimum)

    if (!why) {
      continue
    }

    const isWeakFactor =
      !calc.isImpossible &&
      calc.check === SAFETY_FACTOR &&
      calc.factor !== undefined

    warnings.push({
      kind: isWeakFactor ? WEAK_SAFETY_FACTOR : OUTSIDE_ITS_LIMIT,
      place: {
        type: "rowCell",
        field: "calculations",
        rowId: calc.id,
        column: isWeakFactor ? "ratio" : "result",
      },
      key: calc.id,
      sentence: `${why}.`,
    })
  }

  return warnings
}

function mathGroupsAlsoSent({ values, around }: ScreenAnswers): AlsoSent {
  const minimum = around.limits.min_safety_factor

  return {
    results: [
      {
        title: "Calculations",
        rows: calculationsOf(values).flatMap((calc) => {
          if (calc.id === "") {
            return []
          }

          const passed = passes(calc, minimum)

          return [
            {
              heading: calc.id,
              entries: [
                {
                  label: "Limit",
                  value:
                    calc.limit === undefined
                      ? undefined
                      : resultText(calc.limit),
                },
                {
                  label: "Result",
                  value:
                    calc.result === undefined
                      ? NOTHING
                      : `${calc.isFactor ? factorText(calc.result) : resultText(calc.result)} ${calc.unit}`.trim(),
                },
                {
                  label: "Safety Factor / Ratio",
                  value:
                    calc.factor === undefined
                      ? NOTHING
                      : factorText(calc.factor),
                },
                {
                  label: "Pass?",
                  value:
                    passed === undefined ? NOTHING : passed ? PASS : FAIL,
                },
              ],
            },
          ]
        }),
      },
      designLoadsAlsoSent(around.records[CONSTR_REQS]),
    ],
    limits: [
      {
        label: "Minimum safety factor",
        value:
          minimum === null ? NOT_SET : withUnit(factorLimitMeta, minimum),
      },
    ],
  }
}

export const mathGroupsAiCheck: ScreenAiCheck = {
  toolId: MATH_GROUPS,
  tables: {
    groups: {
      sent: [
        "id",
        "name",
        "action",
        "form",
        "requirements",
        "models",
        "otherBasis",
        "keyMetric",
      ],
      editable: [],
    },
    calculations: {
      sent: [
        "id",
        "purpose",
        "equation",
        ...inputKeys,
        ownCells.equation,
        ownCells.result,
        ownCells.unit,
        ownCells.check,
        "limit",
      ],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: CONSTR_REQS,
      tables: {
        requirements: [
          "id",
          "group",
          "statement",
          "links",
          "propertyClass",
          "tolerance",
          "priority",
          "method",
        ],
        loads: [
          "id",
          "loadCase",
          "assembly",
          "nominal",
          "factor",
          "unit",
          "basis",
          "status",
        ],
      },
    },
  ],
  alsoSent: mathGroupsAlsoSent,
  kinds: [LOAD_LEFT_OUT, NUMBERS_DO_NOT_AGREE],
  instructions: `Check the calculations on this screen against the requirements and loads in context for:
- load_left_out: on table "calculations", pointing at an input cell (such as torque, bendingMoment, load, bearingLoad or overturningMoment), when the input uses a nominal load even though a Design Load with a dynamic factor exists on Constr Reqs & Loads. Name the load ID (such as LD-03) and its design load in why.
- numbers_do_not_agree: on table "calculations", with row and secondRow set to two distinct calculation IDs about the same part that share the same input cell (such as diameter or speed) with different numbers. Set cells to that shared input cell.

For warnings listed in <warnings>, give one practical piece of advice naming the constructional group or part involved. Never propose changing any cell. Always set mode to "note" and value to null.`,
  checkSuggestion: (suggestion, { sent, isWhyRefused }) => {
    if (suggestion.tableKey !== "calculations" || suggestion.rowId === null) {
      return "drop"
    }

    const cellKeys = Object.keys(suggestion.held).filter(
      (key) => !key.startsWith("second:")
    )

    if (cellKeys.length === 0 || cellKeys.some((key) => !inputKeySet.has(key))) {
      return "drop"
    }

    if (suggestion.kind === LOAD_LEFT_OUT) {
      if (suggestion.secondRowId !== null || isWhyRefused) {
        return "drop"
      }

      const loads = sent.otherScreens[CONSTR_REQS]?.tables.loads ?? []
      const byId = new Map(loads.map((row) => [row.key, row]))
      const named = namedIdsIn(suggestion.reason, [...byId.keys()])

      if (named.length === 0) {
        return "drop"
      }

      const inputNumbers = cellKeys
        .map((key) => numericCell(suggestion.held[key]))
        .filter((value): value is number => value !== undefined)

      if (inputNumbers.length === 0) {
        return "drop"
      }

      for (const id of named) {
        const designLoad = designLoadFromSent(byId.get(id)!)

        if (
          designLoad !== undefined &&
          inputNumbers.some((input) => rounded(input) === rounded(designLoad))
        ) {
          return "drop"
        }
      }

      return "note"
    }

    if (suggestion.kind === NUMBERS_DO_NOT_AGREE) {
      if (
        suggestion.secondRowId === null ||
        suggestion.secondRowId === suggestion.rowId
      ) {
        return "drop"
      }

      const rows = sent.screen.tables.calculations ?? []
      const first = rows.find(({ key }) => key === suggestion.rowId)
      const second = rows.find(({ key }) => key === suggestion.secondRowId)

      if (!first || !second) {
        return "drop"
      }

      const hasDisagreeingSharedInput = cellKeys.every((key) => {
        const firstVal = numericCell(first.cells[key])
        const secondVal = numericCell(second.cells[key])

        return (
          firstVal !== undefined &&
          secondVal !== undefined &&
          rounded(firstVal) !== rounded(secondVal)
        )
      })

      return hasDisagreeingSharedInput ? "note" : "drop"
    }

    return "drop"
  },
  warnings: {
    sentText:
      "The constructional groups, calculations, worked results, project limits, and the requirements and design loads are sent to Anthropic, an AI service.",
    find: mathGroupsWarnings,
  },
}
