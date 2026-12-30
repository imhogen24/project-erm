import { withIdsGivenBy } from "@imhogen/engine/records/kept-ids"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"

import type { JsonObject } from "@/db/schema"
import type { ScreenWarning } from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import type { LimitsNow } from "@/lib/project-limits"
import "@/lib/tools"
import { withStarts } from "@/server/limits/read-limits"

import { checkedScreenSuggestions } from "./checks"
import { materialOfScreen, snapshotOfScreen } from "./material"
import type { ScreenAiSuggested } from "./schema"
import { askedWarnings, checkedWarnings } from "./warnings"

// The rules of one screen on answers a test makes, with no database: what they find, what
// they send, and what is left of an answer of the AI.

const toolOf = (toolId: string): ToolDefinition => {
  const tool = getTool(toolId)

  if (!tool) {
    throw new Error(`There is no tool ${toolId}.`)
  }

  return tool
}

// The answers with the IDs the app gives.
export const savedAs = (toolId: string, values: JsonObject): JsonObject =>
  withIdsGivenBy(toolOf(toolId), undefined, values)

// The saved answers with other cells in the row with this ID.
export const withCells = (
  values: JsonObject,
  table: string,
  id: string,
  cells: JsonObject
): JsonObject => ({
  ...values,
  [table]: tableOf(values, table).map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

// The saved answers of each screen, by its ID.
export type SavedScreens = Readonly<Record<string, JsonObject>>

export type CellChange = [
  toolId: string,
  table: string,
  id: string,
  cells: JsonObject,
]

export function changedScreens(
  screens: SavedScreens,
  changes: readonly CellChange[]
): SavedScreens {
  const next = new Map(Object.entries(screens))

  for (const [toolId, table, id, cells] of changes) {
    next.set(toolId, withCells(next.get(toolId) ?? {}, table, id, cells))
  }

  return Object.fromEntries(next)
}

export function rulesOn(
  toolId: string,
  records: SavedScreens,
  limits: Partial<LimitsNow> = {}
) {
  const { rule, kinds } = screenAiCheckOf(toolId)!
  const tool = toolOf(toolId)
  const values = records[toolId]!
  const around: Around = { records, limits: withStarts(limits) }

  const screens = {
    screen: { tool, values },
    otherScreens: Object.fromEntries(
      (rule.otherScreens ?? []).map((other) => [
        other.toolId,
        { tool: toolOf(other.toolId), values: records[other.toolId] ?? {} },
      ])
    ),
    rule,
  }

  const material = materialOfScreen({ ...screens, around })!
  const now = snapshotOfScreen(screens)

  const findings = rule.appFindings?.(now.sent) ?? []

  const warnings: ScreenWarning[] =
    rule.warnings?.find({ values, around }) ?? []

  const asked = askedWarnings(warnings, { kinds, material, values, tool })

  return {
    rule,
    kinds,
    around,
    warnings,
    findings,
    // By kind, as most tests compare them.
    said: (kind: string) =>
      warnings.flatMap((each) => (each.kind === kind ? [each.sentence] : [])),
    text: [material.text, asked.text].filter(Boolean).join("\n\n"),
    sent: material.sent,
    leftOf: (suggestions: readonly ScreenAiSuggested[]) =>
      checkedScreenSuggestions(
        { suggestions: [...suggestions] },
        { rule, kinds, material, now, findings, earlier: [], warnings }
      ),
    // The advice of the AI that may be shown, by the key of its warning.
    advised: (advice: { key: string; advice: string }[]) =>
      checkedWarnings(advice, {
        warnings,
        asked,
        refusedWords: rule.refusedWords,
        values,
        tool,
      }).map(({ warningKey, advice: kept }) => [warningKey, kept]),
  }
}

export type Rules = ReturnType<typeof rulesOn>

export const noteAt = (
  kind: string,
  [table, row, ...cells]: readonly [
    table: string,
    row: string,
    ...cells: string[],
  ],
  {
    quote,
    why = "",
    secondRow = null,
  }: { quote: string; why?: string; secondRow?: string | null }
): ScreenAiSuggested => ({
  kind,
  mode: "note",
  table,
  row,
  secondRow,
  cells: cells.map((cell) => ({ cell, value: null })),
  why,
  quote,
})

// An answer that asks for a new value in every cell that was sent, once for each kind there
// is, and a new row in every table.
export function changesEverywhere({ sent, kinds }: Rules): ScreenAiSuggested[] {
  return Object.keys(kinds).flatMap((kind) =>
    Object.entries(sent.screen.tables).flatMap(([table, rows]) => [
      {
        kind,
        mode: "addition" as const,
        table,
        row: null,
        secondRow: null,
        cells: [{ cell: "name", value: "1" }],
        why: "",
        quote: rows[0]?.key ?? "",
      },
      ...rows.flatMap(({ key, cells }) =>
        Object.entries(cells).flatMap(([cell, held]) =>
          held === ""
            ? []
            : [
                {
                  ...noteAt(kind, [table, key, cell], { quote: held }),
                  mode: "change" as const,
                  cells: [{ cell, value: `${held} 1` }],
                },
              ]
        )
      ),
    ])
  )
}
