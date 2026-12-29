import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import type {
  AlsoSent,
  AnsweredSuggestion,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
  SentAnswers,
} from "@/lib/ai-check"
import { dfmaResultsOf } from "@/lib/cad-dfma"
import { calculationsOf, factorText, resultText } from "@/lib/calculations"
import { bomTotalOf, lineTotalOf, namedPartsOf } from "@/lib/definitive-spec"
import { tableOf } from "@/lib/gate"
import { limitOf, NOT_SET, withUnit } from "@/lib/project-limits"
import { CAD_CLASH_DFMA, DEFINITIVE_SPEC, MATH_GROUPS } from "@/lib/tool-id"
import { BUDGET_NOT_SET, leftText, withinLimit } from "@/lib/total-within"
import { hasWholeWord } from "@/lib/whole-words"

import { NOTHING } from "./lists"

// AI-04 rules for P5b.1-2 Definitive Spec (02C-P5b.1-2).
// Pure functions: calls bomTotalOf and withinLimit (G-3.7) for Over budget, and
// dfmaResultsOf for the DFM-01 target. Never changes any cell.

export const OVER_BUDGET = "over_budget"

export const TOO_MANY_PARTS = "too_many_parts"

export const NOT_FOR_FOOD = "not_for_food"

const budgetLimit = limitOf("budget_cap")

const text = z.string().catch("")

const numberIn = z.number().optional().catch(undefined)

const textIn = (row: JsonObject, key: string) =>
  text.parse(row[key]).trim()

export const definitiveSpecKinds = {
  [OVER_BUDGET]: {
    name: "Over budget",
    fallback: "Look at the dearest parts first.",
    noteOnly: true,
  },
  [TOO_MANY_PARTS]: {
    name: "Too many parts",
    fallback:
      "Look for two parts that never move against each other and are of the same material.",
    noteOnly: true,
  },
  [NOT_FOR_FOOD]: {
    name: "Not for food",
    fallback: "This part touches food. Check that the material may.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

function dfm01TargetOf({ around }: Pick<ScreenAnswers, "around">) {
  const results = dfmaResultsOf(around.records[CAD_CLASH_DFMA], around)

  return results.find(({ id }) => id === "DFM-01")?.target
}

function definitiveSpecWarnings({
  values,
  around,
}: ScreenAnswers): ScreenWarning[] {
  const warnings: ScreenWarning[] = []
  const parts = tableOf(values, "parts")
  const named = namedPartsOf(values)
  const total = bomTotalOf(values) ?? 0
  const cap = around.limits.budget_cap

  if (cap !== null) {
    const budget = withinLimit(total, cap, {
      limit: "budget_cap",
      called: "the cap",
      notSet: BUDGET_NOT_SET,
      over: (sum, by) => `The parts cost ${sum}, ${by} over the budget cap.`,
    })

    if (budget.problem !== undefined) {
      warnings.push({
        kind: OVER_BUDGET,
        place: { type: "table", field: "parts" },
        key: "budget",
        sentence: budget.problem,
        watchedCells: {
          budgetCap: String(cap),
          ...Object.fromEntries(
            parts.map((row, index) => [
              textIn(row, "id") || `row-${index}`,
              `${String(row.quantity ?? "")}:${String(row.unitCost ?? "")}`,
            ])
          ),
        },
      })
    }
  }

  const target = dfm01TargetOf({ around })

  if (target !== undefined && named.length > target) {
    warnings.push({
      kind: TOO_MANY_PARTS,
      place: { type: "table", field: "parts" },
      key: "count",
      sentence: `${named.length} parts, above the target of ${target}.`,
      watchedCells: {
        dfm01Target: String(target),
        parts: named
          .map((row, index) =>
            textIn(row, "id") || `${textIn(row, "name")}#${index}`
          )
          .join(","),
      },
    })
  }

  return warnings
}

function definitiveSpecAlsoSent({ values, around }: ScreenAnswers): AlsoSent {
  const parts = tableOf(values, "parts")
  const namedCount = namedPartsOf(values).length

  const pieces = parts.reduce((sum, row) => {
    const qty = numberIn.parse(row.quantity) ?? 0

    return qty > 0 && Number.isInteger(qty) ? sum + qty : sum
  }, 0)

  const total = bomTotalOf(values) ?? 0
  const cap = around.limits.budget_cap
  const dfm01Target = dfm01TargetOf({ around })

  return {
    results: [
      {
        title: "Parts",
        rows: parts.flatMap((row) => {
          const id = textIn(row, "id")
          const lineTotal = lineTotalOf(row)

          return id === "" || lineTotal === undefined
            ? []
            : [
                {
                  heading: id,
                  entries: [
                    {
                      label: "Line Total (GHS)",
                      value: withUnit(budgetLimit, lineTotal),
                    },
                  ],
                },
              ]
        }),
      },
      {
        title: "Totals",
        rows: [
          {
            heading: "Definitive Spec",
            entries: [
              { label: "Parts specified", value: String(namedCount) },
              { label: "Pieces", value: String(pieces) },
              { label: "BOM total", value: withUnit(budgetLimit, total) },
              {
                label: "Left in the budget",
                value: leftText("budget_cap", total, cap),
              },
            ],
          },
        ],
      },
      {
        title: "Hand calculations",
        rows: calculationsOf(around.records[MATH_GROUPS]).flatMap(
          ({ id, purpose, result, isFactor, unit }) =>
            id === ""
              ? []
              : [
                  {
                    heading: id,
                    entries: [
                      { label: "Purpose", value: purpose },
                      {
                        label: "Result",
                        value:
                          result === undefined
                            ? NOTHING
                            : `${isFactor ? factorText(result) : resultText(result)} ${unit}`.trim(),
                      },
                    ],
                  },
                ]
        ),
      },
    ],
    limits: [
      {
        label: "Budget cap",
        value: cap === null ? NOT_SET : withUnit(budgetLimit, cap),
      },
      {
        label: "DFM-01 target",
        value: dfm01Target === undefined ? undefined : `${dfm01Target} parts`,
      },
    ],
  }
}

const practiceOnParts = ({ screen }: SentAnswers): AnsweredSuggestion[] =>
  (screen.tables.parts ?? []).flatMap(({ key, cells: { material = "" } }) =>
    hasWholeWord(material, ["Mild"])
      ? [
          {
            kind: NOT_FOR_FOOD,
            mode: "note" as const,
            table: "parts",
            row: key,
            secondRow: null,
            cells: [{ cell: "material", value: null }],
            why: definitiveSpecKinds[NOT_FOR_FOOD].fallback,
            quote: material,
          },
        ]
      : []
  )

export const definitiveSpecAiCheck: ScreenAiCheck = {
  toolId: DEFINITIVE_SPEC,
  sentText:
    "The parts (without CAD file names), totals, project limits, calculations and DFM-01 target are sent to Anthropic, an AI service.",
  tables: {
    parts: {
      sent: [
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
      editable: [],
    },
  },
  alsoSent: definitiveSpecAlsoSent,
  kinds: [NOT_FOR_FOOD],
  instructions: `Check each part on this screen for:
- not_for_food: on table "parts", cell "material", when the part touches food (such as a chute, hopper, drum, shell or wash surface) and its material or treatment is not fit for food contact (for example mild steel or uncoated carbon steel).

For warnings listed in <warnings>, give one practical piece of advice naming the parts to look at. Never propose changing any cell. Always set mode to "note" and value to null.`,
  checkSuggestion: (suggestion) =>
    suggestion.kind === NOT_FOR_FOOD &&
    suggestion.tableKey === "parts" &&
    suggestion.rowId !== null &&
    suggestion.secondRowId === null &&
    "material" in suggestion.held
      ? "note"
      : "drop",
  warnings: {
    find: definitiveSpecWarnings,
  },
  practice: practiceOnParts,
}
