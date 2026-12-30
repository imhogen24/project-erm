import type { JsonObject } from "@imhogen/engine/db/schema"
import { getTool } from "@imhogen/engine/tools/registry"

import type { AnsweredSuggestion, ScreenAnswers } from "@/lib/ai-check"
import { screenAiCheckOf } from "@/lib/ai-checks"
import { energyBalanceOf, seasonalCasesOf } from "@/lib/energy-balance"
import { peakText } from "@/lib/equipment"
import { tableOf, type GateWork } from "@/lib/gate"
import { closureLimitOf, streamsOf } from "@/lib/mass-balance"
import { startingLimits } from "@/lib/project-limits"
import {
  DESIGN_BASIS,
  ENERGY_BALANCE,
  EQUIPMENT_SCHEDULE,
  MASS_BALANCE,
} from "@/lib/tool-id"
import type { WarningAdvice } from "@/server/ai-check/schema"
import { checkedScreenSuggestions } from "@/server/ai-check/checks"
import { materialOfScreen, snapshotOfScreen } from "@/server/ai-check/material"
import { askedWarnings, checkedWarnings } from "@/server/ai-check/warnings"

import { newLine } from "./03H/testing"

// The AI helper of 03D, 03E and 03G on the sample flour line, for the tests of its rules.
// The caller loads "@/lib/tools" first.

export type LineRecords = GateWork["records"]

// Every screen of the line, with the IDs a save gives.
export const lineRecords = (): LineRecords => ({ ...newLine().records })

// The records with some cells of one row changed.
export function withCells(
  records: LineRecords,
  toolId: string,
  table: string,
  rowId: string,
  cells: JsonObject
): LineRecords {
  const payload = records[toolId]!

  if (!tableOf(payload, table).some(({ id }) => id === rowId)) {
    throw new Error(`No ${rowId} in ${table} of ${toolId}`)
  }

  return {
    ...records,
    [toolId]: {
      ...payload,
      [table]: tableOf(payload, table).map((row) =>
        row.id === rowId ? { ...row, ...cells } : row
      ),
    },
  }
}

// What the server gives a screen of the line (server/phases/around-screen.ts).
export function answersOn(toolId: string, records: LineRecords): ScreenAnswers {
  const [p31, p32, p33] = [DESIGN_BASIS, MASS_BALANCE, ENERGY_BALANCE].map(
    (each) => records[each]
  )

  const around = { limits: startingLimits, records }

  if (toolId !== EQUIPMENT_SCHEDULE || !p31 || !p32 || !p33) {
    return { values: records[toolId]!, around }
  }

  const streams = streamsOf(p32, p31).filter(({ isFinished }) => isFinished)
  const limit = closureLimitOf(startingLimits)
  const energy = energyBalanceOf(p33, p31, p32, limit, streams)

  const { peak } = seasonalCasesOf(p33, p31, p32, startingLimits, {
    streams,
    energy,
  })

  return {
    values: records[toolId]!,
    around: {
      ...around,
      peak: peakText(peak),
      balance: { streams, units: energy.units },
    },
  }
}

export const warningsOn = (toolId: string, records: LineRecords) =>
  screenAiCheckOf(toolId)!.rule.warnings?.find(answersOn(toolId, records)) ?? []

export function materialOn(toolId: string, records: LineRecords) {
  const { rule } = screenAiCheckOf(toolId)!
  const { values, around } = answersOn(toolId, records)

  const otherScreens = Object.fromEntries(
    (rule.otherScreens ?? []).flatMap(({ toolId: other }) => {
      const held = records[other]

      return held ? [[other, { tool: getTool(other)!, values: held }]] : []
    })
  )

  const input = {
    screen: { tool: getTool(toolId)!, values },
    otherScreens,
    rule,
  }

  return {
    material: materialOfScreen({ ...input, around })!,
    now: snapshotOfScreen(input),
  }
}

// What is left of an answer of the AI after every check.
export function keptOf(
  toolId: string,
  records: LineRecords,
  ...suggestions: AnsweredSuggestion[]
) {
  const { rule, kinds } = screenAiCheckOf(toolId)!

  return checkedScreenSuggestions(
    { suggestions },
    {
      rule,
      kinds,
      ...materialOn(toolId, records),
      findings: [],
      earlier: [],
      warnings: warningsOn(toolId, records),
    }
  )
}

// The advice each warning keeps, by its key. None is the app's own.
export function adviceOn(
  toolId: string,
  records: LineRecords,
  advice: WarningAdvice[]
) {
  const { rule, kinds } = screenAiCheckOf(toolId)!
  const warnings = warningsOn(toolId, records)
  const tool = getTool(toolId)!
  const { values } = answersOn(toolId, records)
  const { material } = materialOn(toolId, records)

  const asked = askedWarnings(warnings, { kinds, material, values, tool })

  return {
    asked: asked.text,
    kept: Object.fromEntries(
      checkedWarnings(advice, {
        warnings,
        asked,
        refusedWords: rule.refusedWords,
        values,
        tool,
      }).map((each) => [each.warningKey, each.advice])
    ),
  }
}

export const note = (
  kind: string,
  table: string,
  row: string,
  cell: string,
  quote: string,
  why = ""
): AnsweredSuggestion => ({
  kind,
  mode: "note",
  table,
  row,
  secondRow: null,
  cells: [{ cell, value: null }],
  why,
  quote,
})
