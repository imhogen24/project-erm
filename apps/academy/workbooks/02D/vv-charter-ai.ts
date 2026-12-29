import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { z } from "zod"

import type {
  AlsoSent,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
} from "@/lib/ai-check"
import {
  designLoadsAlsoSent,
  namedIdsIn,
  namedLoadsRestedOn,
} from "@/lib/ai-load-helpers"
import { resultText } from "@/lib/calculations"
import { tableOf } from "@/lib/gate"
import { limitOf, NOT_SET, withUnit } from "@/lib/project-limits"
import { allowableOf } from "@/lib/simulation"
import { CONSTR_REQS, DEFINITIVE_SPEC, VV_CHARTER } from "@/lib/tool-id"

import { loadCasesTable, materialsTable } from "./tables"

// AI-04 rules for P4.1 V&V Charter & BCs (02D-P4.1).
// Pure functions: checks material properties, applied loads against covered loads, and
// overly rigid boundary conditions. Never changes any cell.

export const PROPERTY_LOOKS_WRONG = "property_looks_wrong"

export const LOAD_NOT_APPLIED = "load_not_applied"

export const HELD_TOO_FIRMLY = "held_too_firmly"

const propertyCells = new Set(["elastic", "poisson", "yield"])

const factorLimitMeta = limitOf("min_safety_factor")

const text = z.string().catch("")

export const vvCharterKinds = {
  [PROPERTY_LOOKS_WRONG]: {
    name: "Property looks wrong",
    fallback:
      "This value does not fit the material. Check the data sheet and the unit.",
    noteOnly: true,
  },
  [LOAD_NOT_APPLIED]: {
    name: "Load not applied",
    fallback: "A load this case covers is not applied in full.",
    noteOnly: true,
  },
  [HELD_TOO_FIRMLY]: {
    name: "Held too firmly",
    fallback:
      "The real support moves more than this. Too firm a support hides stress.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

function vvCharterAlsoSent({ values, around }: ScreenAnswers): AlsoSent {
  const minimum = around.limits.min_safety_factor

  return {
    results: [
      {
        title: materialsTable.label,
        rows: tableOf(values, materialsTable.key).flatMap((row) => {
          const id = text.parse(row.id).trim()
          const allowable = allowableOf(row)

          return id === "" || allowable === undefined
            ? []
            : [
                {
                  heading: id,
                  entries: [
                    {
                      label: "Allowable (MPa)",
                      value: resultText(allowable),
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

export const vvCharterAiCheck: ScreenAiCheck = {
  toolId: VV_CHARTER,
  sentText:
    "The materials (without Locked?), load cases (without De-Featured? and BCs Locked?), worked allowables, design loads and parts are sent to Anthropic, an AI service.",
  tables: {
    [materialsTable.key]: {
      sent: [
        "id",
        "name",
        "parts",
        "elastic",
        "poisson",
        "yield",
        "targetFactor",
      ],
      editable: [],
    },
    [loadCasesTable.key]: {
      sent: [
        "id",
        "part",
        "material",
        "methods",
        "loads",
        "applied",
        "conditions",
        "maxDeflection",
      ],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: CONSTR_REQS,
      tables: {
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
    {
      toolId: DEFINITIVE_SPEC,
      tables: {
        parts: [
          "id",
          "name",
          "material",
          "treatment",
          "models",
          "otherBasis",
          "quantity",
          "unitCost",
          "tolerance",
        ],
      },
    },
  ],
  alsoSent: vvCharterAlsoSent,
  kinds: [PROPERTY_LOOKS_WRONG, LOAD_NOT_APPLIED, HELD_TOO_FIRMLY],
  instructions: `Check the materials and simulation load cases on this screen against the loads and parts in context for:
- property_looks_wrong: on table "materials", cell "elastic", "poisson" or "yield", when the entered value cannot be right for that material grade (for example a decimal point off or wrong unit).
- load_not_applied: on table "cases", cell "applied", when a load listed in Loads Covered is missing from Applied Load / Excitation or stands there without its dynamic factor. Name the covered load ID (such as LD-03) and its design load in why.
- held_too_firmly: on table "cases", cell "conditions", when the boundary condition stops a movement that the real support allows (for example fixing a bearing seat or rubber pad in all directions).

Never propose changing any cell. Always set mode to "note" and value to null.`,
  checkSuggestion: (suggestion, { sent, isWhyRefused }) => {
    if (suggestion.rowId === null || suggestion.secondRowId !== null) {
      return "drop"
    }

    const cellKeys = Object.keys(suggestion.held).filter(
      (key) => !key.startsWith("second:")
    )

    if (suggestion.kind === PROPERTY_LOOKS_WRONG) {
      return suggestion.tableKey === materialsTable.key &&
        cellKeys.length > 0 &&
        cellKeys.every((key) => propertyCells.has(key))
        ? "note"
        : "drop"
    }

    if (suggestion.kind === LOAD_NOT_APPLIED) {
      if (
        suggestion.tableKey !== loadCasesTable.key ||
        !("applied" in suggestion.held) ||
        isWhyRefused
      ) {
        return "drop"
      }

      const caseRow = (sent.screen.tables[loadCasesTable.key] ?? []).find(
        ({ key }) => key === suggestion.rowId
      )

      if (!caseRow) {
        return "drop"
      }

      const covered = new Set(picksOf(caseRow.cells.loads ?? ""))

      const knownLoadIds = [
        ...new Set([
          ...(sent.otherScreens[CONSTR_REQS]?.tables.loads ?? []).map(
            ({ key }) => key
          ),
          ...covered,
        ]),
      ]

      const named = namedIdsIn(suggestion.reason, knownLoadIds)

      if (named.length === 0 || named.some((id) => !covered.has(id))) {
        return "drop"
      }

      return "note"
    }

    if (suggestion.kind === HELD_TOO_FIRMLY) {
      return suggestion.tableKey === loadCasesTable.key &&
        "conditions" in suggestion.held
        ? "note"
        : "drop"
    }

    return "drop"
  },
  restsOn: ({ kind, rowId, reason }, sent) => {
    if (kind !== LOAD_NOT_APPLIED || rowId === null) {
      return {}
    }

    const caseRow = (sent.screen.tables[loadCasesTable.key] ?? []).find(
      ({ key }) => key === rowId
    )

    if (!caseRow) {
      return {}
    }

    const covered = new Set(picksOf(caseRow.cells.loads ?? ""))

    return namedLoadsRestedOn(reason, sent, covered)
  },
}
