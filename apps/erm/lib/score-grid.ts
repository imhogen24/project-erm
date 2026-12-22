import { z } from "zod"

import type { JsonValue } from "@/db/schema"
import { conceptNameAt } from "@/lib/concept-grid"

// A score grid (P4.3's Believe evaluation matrix): fixed criteria rows and
// column groups, one per synthesis. The grid starts on one group per concept
// of another tool's locked concept grid (P4.2a), which stay; the person adds
// more and removes the ones they added. Each group holds two typed scores
// per criterion, such as Knowledge and Confidence, and, once for the group, a
// decision and remarks. The Believe value of each cell, each group's total
// and its risk are worked out here, on the server and in the browser alike,
// and never stored.

export type ScoreGridScores = Record<string, number | null>

export type ScoreGridGroup = {
  // Started from the source tool's concept of the same place, so it stays.
  source?: boolean
  // One entry per criterion, in order.
  scores: ScoreGridScores[]
  decision?: string
  remarks?: string
}

export type ScoreGridValue = { groups: ScoreGridGroup[] }

// What a score grid's definition gives these helpers.
export type ScoreGridRules = {
  rows: readonly string[]
  groupName: string
  groupsFrom: { conceptName: string }
  scores: readonly {
    key: string
    label: string
    min: number
    max: number
    decimals: number
  }[]
  believe: { knowledge: string; confidence: string }
  summary: {
    bands: { ranges: readonly { atLeast?: number; meaning: string }[] }
  }
}

const score = z.number().refine(Number.isFinite).nullable().catch(null)

const group = z
  .object({
    source: z.boolean().optional().catch(undefined),
    scores: z.array(z.record(z.string(), score).catch({})).catch([]),
    decision: z.string().optional().catch(undefined),
    remarks: z.string().optional().catch(undefined),
  })
  .catch({ scores: [] })

export const scoreGridValue = z
  .object({ groups: z.array(group).catch([]) })
  .catch({ groups: [] })

export function scoreGridOf(
  value: ScoreGridValue | JsonValue | undefined
): ScoreGridValue {
  return scoreGridValue.parse(value)
}

// A group with nothing in it, one empty entry per criterion.
export function emptyGroup(rowCount: number, source = false): ScoreGridGroup {
  return {
    ...(source && { source: true }),
    scores: Array.from({ length: rowCount }, () => ({})),
  }
}

// How many groups lead the grid as the source tool's concepts.
export function sourceCount(value: ScoreGridValue): number {
  const first = value.groups.findIndex((each) => !each.source)

  return first === -1 ? value.groups.length : first
}

function capitalised(text: string) {
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`
}

// A group's title, such as "Synthesis 1 · Concept A" for one started from
// P4.2a's Concept A, or "Synthesis 4" for one the person added.
export function groupTitle(
  field: Pick<ScoreGridRules, "groupName" | "groupsFrom">,
  value: ScoreGridValue,
  index: number
): string {
  const name = `${capitalised(field.groupName)} ${index + 1}`

  return value.groups[index]?.source
    ? `${name} · ${conceptNameAt(field.groupsFrom.conceptName, index)}`
    : name
}

// Believe = K × C + (1 − K) × (1 − C), empty while either is missing.
export function believeOf(
  knowledge: number | null | undefined,
  confidence: number | null | undefined
): number | undefined {
  if (
    knowledge === null ||
    knowledge === undefined ||
    confidence === null ||
    confidence === undefined
  ) {
    return undefined
  }

  return knowledge * confidence + (1 - knowledge) * (1 - confidence)
}

// The Believe value of each criterion of a group, in full precision.
export function groupBelieves(
  field: Pick<ScoreGridRules, "rows" | "believe">,
  each: ScoreGridGroup
): (number | undefined)[] {
  return field.rows.map((_, index) => {
    const scores = each.scores[index] ?? {}

    return believeOf(
      scores[field.believe.knowledge],
      scores[field.believe.confidence]
    )
  })
}

// A group's total: the average of its Believe values that are worked out,
// in full precision, or empty while there are none.
export function groupTotal(
  field: Pick<ScoreGridRules, "rows" | "believe">,
  each: ScoreGridGroup
): number | undefined {
  const values = groupBelieves(field, each).filter(
    (believe): believe is number => believe !== undefined
  )

  if (values.length === 0) {
    return undefined
  }

  return values.reduce((sum, believe) => sum + believe, 0) / values.length
}

// What a total means: the first range it reaches, top down; a range with no
// `atLeast` takes anything left. Empty while there is no total.
export function bandOf(
  field: Pick<ScoreGridRules, "summary">,
  total: number | undefined
): string {
  if (total === undefined) {
    return ""
  }

  const range = field.summary.bands.ranges.find(
    (each) => each.atLeast === undefined || total >= each.atLeast
  )

  return range?.meaning ?? ""
}

// A worked-out value as shown, to two places, or empty.
export function shownScore(value: number | undefined): string {
  return value === undefined ? "" : value.toFixed(2)
}

// Whether `text` may stand in a score's input as it is typed: digits with
// at most `decimals` places, never past `max`, such as "0", "0.", "0.8" and
// "1" for 0 to 1 with two places. Anything else is refused as it is typed.
export function allowedScoreText(
  text: string,
  bounds: { min: number; max: number; decimals: number }
): boolean {
  if (text === "" || (text === "." && bounds.decimals > 0)) {
    return true
  }

  const places = bounds.decimals > 0 ? `(\\.\\d{0,${bounds.decimals}})?` : ""

  if (!new RegExp(`^\\d*${places}$`).test(text)) {
    return false
  }

  const number = Number(text)

  return Number.isFinite(number) && number <= bounds.max
}

// A score as stored from its typed text: a number in bounds, or null.
export function scoreFromText(
  text: string,
  bounds: { min: number; max: number }
): number | null {
  const trimmed = text.trim()

  if (trimmed === "" || trimmed === ".") {
    return null
  }

  const number = Number(trimmed)

  return Number.isFinite(number) && number >= bounds.min && number <= bounds.max
    ? number
    : null
}
