import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"

import type {
  AlsoSent,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import { resultText } from "@/lib/calculations"
import { redlineChecksOf } from "@/lib/drawing-qa"
import {
  massText,
  partsCostOf,
  partsMassOf,
  partsOf,
  partsTotalsOf,
  simulationChangesOf,
} from "@/lib/parts-list"
import { limitOf, NOT_SET, rounded, withUnit } from "@/lib/project-limits"
import { DEFINITIVE_SPEC, EDDMS_QA, FEA_RESULTS, MASTER_BOM } from "@/lib/tool-id"

import {
  drawingsTable,
  PASS,
  PENDING_FIX,
  redlinesTable,
} from "./drawing-tables"
import { gate } from "./gate"
import { changesTable, partsTable } from "./tables"

// AI-04 helper rules for 02E: Master BOM (02E-P6.1) and EDDMS 7-Gate & QA (02E-P6.3).
// Pure functions: runs in the browser and on the server, never imports server/.

export const OVER_BUDGET = "over_budget"

export const TOO_HEAVY = "too_heavy"

export const OPEN_REDLINE = "open_redline"

export const PRICE_HAS_MOVED = "price_has_moved"

export const CHANGE_NOT_IN_PART = "change_not_in_part"

export const DOES_NOT_MATCH_PARTS_LIST = "does_not_match_parts_list"

export const PASSED_ASKS_CHANGE = "passed_asks_change"

const REFUSED_WORDS = ["safe", "safely", "harmless"] as const

const budgetLimit = limitOf("budget_cap")

const massLimit = limitOf("max_dry_mass")

const costCheck = gate.checks.find(({ id }) => id === "G-5.2")!

const massCheck = gate.checks.find(({ id }) => id === "G-5.3")!

const escaped = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const hasId = (text: string, id: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}_-])${escaped(id)}(?![\\p{L}\\p{N}_-])`,
    "iu"
  ).test(text)

const withHotspots = ({ values, around }: ScreenAnswers): JsonObject =>
  values.hotspots === undefined
    ? { ...values, hotspots: around.records[MASTER_BOM]?.hotspots ?? [] }
    : values

function masterBomWarnings({ values, around }: ScreenAnswers): ScreenWarning[] {
  const { limits } = around
  const warnings: ScreenWarning[] = []
  const cost = partsCostOf(values)

  if (
    cost !== undefined &&
    limits.budget_cap !== null &&
    rounded(limits.budget_cap - cost) < 0
  ) {
    const { problem } = costCheck.run({
      records: { [MASTER_BOM]: values },
      limits,
    })

    if (problem) {
      warnings.push({
        kind: OVER_BUDGET,
        place: { type: "table", field: partsTable.key },
        key: "budget",
        sentence: problem,
        watchedCells: {
          totalCost: String(cost),
          budgetCap: String(limits.budget_cap),
        },
      })
    }
  }

  const mass = partsMassOf(values)

  if (
    mass !== undefined &&
    limits.max_dry_mass !== null &&
    rounded(limits.max_dry_mass - mass) < 0
  ) {
    const { problem } = massCheck.run({
      records: { [MASTER_BOM]: values },
      limits,
    })

    if (problem) {
      warnings.push({
        kind: TOO_HEAVY,
        place: { type: "table", field: partsTable.key },
        key: "mass",
        sentence: problem,
        watchedCells: {
          totalMass: String(mass),
          maxDryMass: String(limits.max_dry_mass),
        },
      })
    }
  }

  return warnings
}

function masterBomAlsoSent(input: ScreenAnswers): AlsoSent {
  const payload = withHotspots(input)
  const { limits } = input.around
  const parts = partsOf(payload)
  const totals = partsTotalsOf(payload, limits)
  const changes = simulationChangesOf(payload)

  return {
    results: [
      {
        title: partsTable.label,
        rows: parts.flatMap(({ id, totalMass, totalCost }) =>
          id === ""
            ? []
            : [
                {
                  heading: id,
                  entries: [
                    {
                      label: "Total Mass (kg)",
                      value:
                        totalMass === undefined
                          ? undefined
                          : resultText(totalMass),
                    },
                    {
                      label: "Total Cost (GHS)",
                      value:
                        totalCost === undefined
                          ? undefined
                          : withUnit(budgetLimit, totalCost),
                    },
                  ],
                },
              ]
        ),
      },
      {
        title: "Parts totals",
        rows: [
          {
            heading: "Totals",
            entries: [
              { label: "Total mass", value: `${massText(totals.totalMass)} kg` },
              { label: "Mass left", value: totals.massLeft },
              {
                label: "Cost of made parts",
                value: withUnit(budgetLimit, totals.madeCost),
              },
              {
                label: "Cost of bought parts",
                value: withUnit(budgetLimit, totals.boughtCost),
              },
              {
                label: "Total cost",
                value: withUnit(budgetLimit, totals.totalCost),
              },
              { label: "Budget left", value: totals.budgetLeft },
            ],
          },
        ],
      },
      {
        title: changesTable.label,
        rows: changes.rows.flatMap(({ hotspot, modification, partsChanged }) =>
          hotspot === ""
            ? []
            : [
                {
                  heading: hotspot,
                  entries: [
                    { label: "CAD Modification", value: modification },
                    {
                      label: "Parts Changed",
                      value: partsChanged.join(", "),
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
        value:
          limits.budget_cap === null
            ? NOT_SET
            : withUnit(budgetLimit, limits.budget_cap),
      },
      {
        label: "Maximum dry mass",
        value:
          limits.max_dry_mass === null
            ? NOT_SET
            : withUnit(massLimit, limits.max_dry_mass),
      },
    ],
  }
}

const masterBomAiCheck: ScreenAiCheck = {
  toolId: MASTER_BOM,
  tables: {
    [partsTable.key]: {
      sent: [
        "id",
        "partNumber",
        "name",
        "subAssembly",
        "level",
        "quantity",
        "makeBuy",
        "material",
        "unitMass",
        "unitCost",
      ],
      editable: [],
    },
    [changesTable.key]: {
      sent: ["hotspot", "partsChanged"],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: DEFINITIVE_SPEC,
      tables: {
        parts: ["id", "name", "material", "unitCost"],
      },
    },
    {
      toolId: FEA_RESULTS,
      tables: {
        hotspots: ["id", "hotspot", "change"],
      },
    },
  ],
  alsoSent: masterBomAlsoSent,
  kinds: [PRICE_HAS_MOVED, CHANGE_NOT_IN_PART],
  refusedWords: REFUSED_WORDS,
  instructions: `Review the Master BOM against the Definitive Spec parts and simulation hotspots in context. Write notes only; never propose cell changes.
- price_has_moved (on parts, cell unitCost): flag a part whose Unit Cost differs by at least 1.5 times from the same part's Unit Cost in the Definitive Spec (02C-P5b.1-2). Name exactly one PRT-xx row ID from the Definitive Spec and its price in why.
- change_not_in_part (on parts, cell name or material): flag a part named in Parts Changed of a simulation change row when its Part / Component Name or Material Grade still reflects the old size or material before the CAD Modification.
- For over_budget or too_heavy warnings in <warnings>, point to the dearest or heaviest parts from the BOM.`,
  sentText:
    "The parts list (without files), worked totals, project limits, simulation changes, Definitive Spec parts and hotspots are sent to Anthropic, an AI service.",
  warnings: {
    find: masterBomWarnings,
  },
  checkSuggestion(suggestion, { sent, isWhyRefused }) {
    if (suggestion.kind === PRICE_HAS_MOVED) {
      if (
        isWhyRefused ||
        suggestion.tableKey !== partsTable.key ||
        suggestion.rowId === null ||
        !("unitCost" in suggestion.held)
      ) {
        return "drop"
      }

      const bomRow = (sent.screen.tables[partsTable.key] ?? []).find(
        ({ key }) => key === suggestion.rowId
      )

      const bomCost = Number(bomRow?.cells.unitCost)

      const specRows = sent.otherScreens[DEFINITIVE_SPEC]?.tables.parts ?? []
      const matched = specRows.filter(({ key }) => hasId(suggestion.reason, key))

      if (matched.length !== 1) {
        return "drop"
      }

      const specCost = Number(matched[0]!.cells.unitCost)

      if (
        !Number.isFinite(bomCost) ||
        !Number.isFinite(specCost) ||
        bomCost <= 0 ||
        specCost <= 0
      ) {
        return "drop"
      }

      const dearer = Math.max(bomCost, specCost)
      const cheaper = Math.min(bomCost, specCost)

      return rounded(dearer / cheaper) < 1.5 ? "drop" : "keep"
    }

    if (suggestion.kind === CHANGE_NOT_IN_PART) {
      if (
        suggestion.tableKey !== partsTable.key ||
        suggestion.rowId === null ||
        (!("name" in suggestion.held) && !("material" in suggestion.held))
      ) {
        return "drop"
      }

      const changedPartIds = new Set(
        (sent.screen.tables[changesTable.key] ?? []).flatMap((row) =>
          picksOf(row.cells.partsChanged)
        )
      )

      return changedPartIds.has(suggestion.rowId) ? "keep" : "drop"
    }

    return "drop"
  },
}

function eddmsQaWarnings({ values }: ScreenAnswers): ScreenWarning[] {
  return redlineChecksOf(values).flatMap((check) =>
    check.isComplete && check.status === PENDING_FIX && check.id !== ""
      ? [
          {
            kind: OPEN_REDLINE,
            place: {
              type: "rowCell",
              field: redlinesTable.key,
              rowId: check.id,
              column: "status",
            },
            key: check.id,
            sentence: `${check.id} is not closed.`,
          },
        ]
      : []
  )
}

const eddmsQaAiCheck: ScreenAiCheck = {
  toolId: EDDMS_QA,
  tables: {
    [drawingsTable.key]: {
      sent: ["id", "title", "revision"],
      editable: [],
    },
    [redlinesTable.key]: {
      sent: [
        "id",
        "focusArea",
        "sheets",
        "item",
        "finding",
        "result",
        "status",
        "action",
      ],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: MASTER_BOM,
      tables: {
        [partsTable.key]: ["id", "partNumber", "name", "quantity", "material"],
      },
    },
  ],
  kinds: [DOES_NOT_MATCH_PARTS_LIST, PASSED_ASKS_CHANGE],
  // Only true of a row that passed.
  restsOn: { [PASSED_ASKS_CHANGE]: { row: ["result"] } },
  refusedWords: REFUSED_WORDS,
  instructions: `Review the drawing titles and redline checks against the Master BOM in context. Write notes only; never propose cell changes.
- does_not_match_parts_list (on drawings cell title, or redlines cell item, finding or action): flag text that names a different size, material, quantity or part number than the Master BOM. Name at least one BOM-xx row ID from the Master BOM in why.
- passed_asks_change (on redlines cell finding): flag a row whose Result is Pass when the Audit Finding / Redline Note says something must still be corrected or changed.
- For open_redline warnings in <warnings>, advise what to update on the drawing and check again.`,
  sentText:
    "The drawing titles and revisions, redline checks (without owners or drawings) and Master BOM parts are sent to Anthropic, an AI service.",
  warnings: {
    find: eddmsQaWarnings,
  },
  checkSuggestion(suggestion, { sent, isWhyRefused }) {
    if (suggestion.kind === DOES_NOT_MATCH_PARTS_LIST) {
      if (isWhyRefused) {
        return "drop"
      }

      const onDrawing =
        suggestion.tableKey === drawingsTable.key && "title" in suggestion.held

      const onRedline =
        suggestion.tableKey === redlinesTable.key &&
        ("item" in suggestion.held ||
          "finding" in suggestion.held ||
          "action" in suggestion.held)

      if (!onDrawing && !onRedline) {
        return "drop"
      }

      const bomRows =
        sent.otherScreens[MASTER_BOM]?.tables[partsTable.key] ?? []

      return bomRows.some(({ key }) => hasId(suggestion.reason, key))
        ? "keep"
        : "drop"
    }

    if (suggestion.kind === PASSED_ASKS_CHANGE) {
      if (
        suggestion.tableKey !== redlinesTable.key ||
        suggestion.rowId === null ||
        !("finding" in suggestion.held)
      ) {
        return "drop"
      }

      const row = (sent.screen.tables[redlinesTable.key] ?? []).find(
        ({ key }) => key === suggestion.rowId
      )

      return row?.cells.result === PASS ? "keep" : "drop"
    }

    return "drop"
  },
}

export const kinds02E = {
  [OVER_BUDGET]: {
    name: "Over budget",
    fallback: "Look at the dearest parts first.",
    noteOnly: true,
  },
  [TOO_HEAVY]: {
    name: "Too heavy",
    fallback: "Look at the heaviest parts first.",
    noteOnly: true,
  },
  [OPEN_REDLINE]: {
    name: "Open redline",
    fallback: "Correct the drawing, issue it again and check it again.",
    noteOnly: true,
  },
  [PRICE_HAS_MOVED]: {
    name: "Price has moved",
    fallback: "This part had another price in the Definitive Spec.",
    noteOnly: true,
  },
  [CHANGE_NOT_IN_PART]: {
    name: "Change not in the part",
    fallback: "The simulation change is not in this part yet.",
    noteOnly: true,
  },
  [DOES_NOT_MATCH_PARTS_LIST]: {
    name: "Does not match the parts list",
    fallback: "This is not what the parts list says.",
    noteOnly: true,
  },
  [PASSED_ASKS_CHANGE]: {
    name: "Passed, but asks for a change",
    fallback: "The note asks for a correction, so this has not passed.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const aiCheck: WorkbookAiCheck = {
  kinds: kinds02E,
  screens: {
    [MASTER_BOM]: masterBomAiCheck,
    [EDDMS_QA]: eddmsQaAiCheck,
  },
}
