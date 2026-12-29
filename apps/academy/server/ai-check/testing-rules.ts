import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { getTool } from "@imhogen/engine/tools/registry"

import type { JsonObject } from "@/db/schema"
import type { AnsweredSuggestion } from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { startingLimits, type LimitsNow } from "@/lib/project-limits"
import "@/lib/tools"

import { checkedScreenSuggestions } from "./checks"
import { materialOfScreen, snapshotOfScreen } from "./material"
import { askedWarnings, checkedWarnings } from "./warnings"

// Runs the rules of a screen on answers, as a check does, but with no database. For the
// tests of the rules of a workbook.

export type Records = Record<string, JsonObject>

// The screens as they are saved, with the IDs the app gives.
export const savedRecords = (
  screens: readonly (readonly [string, JsonObject])[]
): Records =>
  Object.fromEntries(
    screens.map(([toolId, values]) => [
      toolId,
      withGivenIds(toolId, undefined, values),
    ])
  )

// The records with other answers in one row, known by its ID.
export const withRow = (
  records: Records,
  { toolId, table, id }: { toolId: string; table: string; id: string },
  change: JsonObject
) => ({
  ...records,
  [toolId]: {
    ...records[toolId],
    [table]: tableOf(records[toolId], table).map((row) =>
      row.id === id ? { ...row, ...change } : row
    ),
  },
})

export function rulesOn(
  toolId: string,
  records: Records,
  limits: LimitsNow = startingLimits
) {
  const { rule, kinds } = screenAiCheckOf(toolId)!
  const tool = getTool(toolId)!
  const values = records[toolId]!
  const around: Around = { records, limits }

  const input = {
    screen: { tool, values },
    otherScreens: Object.fromEntries(
      (rule.otherScreens ?? []).map(({ toolId: other }) => [
        other,
        { tool: getTool(other)!, values: records[other]! },
      ])
    ),
    rule,
  }

  const material = materialOfScreen({ ...input, around })!
  const warnings = rule.warnings?.find({ values, around }) ?? []
  const asked = askedWarnings(warnings, { kinds, material, values, tool })

  return {
    rule,
    warnings,
    material,
    // Everything the AI gets of the answers.
    sentText: [material.text, asked.text].join("\n\n"),
    // What is left of the AI's own suggestions.
    notes: (...suggestions: AnsweredSuggestion[]) =>
      checkedScreenSuggestions(
        { suggestions },
        {
          rule,
          kinds,
          material,
          now: snapshotOfScreen(input),
          findings: [],
          earlier: [],
          warnings,
        }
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

// One note as the AI answers it.
export const noted = (
  kind: string,
  [table, row, cells]: readonly [string, string, readonly string[]],
  {
    why,
    quote,
    secondRow = null,
  }: {
    why: string
    quote: string
    secondRow?: string | null
  }
): AnsweredSuggestion => ({
  kind,
  mode: "note",
  table,
  row,
  secondRow,
  cells: cells.map((cell) => ({ cell, value: null })),
  why,
  quote,
})
