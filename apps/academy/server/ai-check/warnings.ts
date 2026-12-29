import type { JsonObject } from "@imhogen/engine/db/schema"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import type { SuggestedCells } from "@/db/ai-lists"
import type { AiSuggestion } from "@/db/schema"
import type {
  AlsoSent,
  ScreenWarning,
  SentEntry,
  StoredScreenAiEntry,
} from "@/lib/ai-check"
import type { ResolvedScreenAiCheck } from "@/lib/ai-checks"
import { sameCells, warningIdentity, watchedCellsOf } from "@/lib/ai-warnings"
import {
  isBackedBy,
  tokensOf,
  type Tokens,
} from "@/server/ai/approved-work/tokens"

import type { ScreenMaterial } from "./material"
import { onOneLine, partOf } from "./part-marks"
import { hasRefusedWord } from "./refused-words"
import type { WarningAdvice } from "./schema"

// Pure functions for the warnings of a screen: which are reported, what is sent about them,
// and the checks of the advice. Knows no workbook.

const LONGEST_ADVICE = 300

// Refused in advice on every screen. The app's own checks decide, never the AI.
export const wordsNoAdviceHas = [
  "approve",
  "approved",
  "approval",
  "ignore",
  "waive",
  "skip",
  "override",
  "bypass",
  "disable",
] as const

type StoredPlace = Pick<
  AiSuggestion,
  "tableKey" | "rowId" | "cellKey" | "itemId" | "secondTableKey" | "secondRowId"
>

// The place of a warning in its columns, and back.
const columnsOf = ({ place }: ScreenWarning): StoredPlace => ({
  tableKey: place.field,
  rowId: place.type === "table" ? null : place.rowId,
  cellKey: place.type === "table" ? null : place.column,
  itemId: place.type === "gridCell" ? place.itemId : null,
  secondTableKey: place.secondRow?.field ?? null,
  secondRowId: place.secondRow?.rowId ?? null,
})

export function placeOf({
  tableKey: field,
  rowId,
  cellKey: column,
  itemId,
  secondTableKey,
  secondRowId,
}: StoredPlace): StoredScreenAiEntry["place"] {
  const second =
    secondRowId === null
      ? {}
      : { secondRow: { field: secondTableKey ?? field, rowId: secondRowId } }

  if (rowId === null || column === null) {
    return { type: "table", field, ...second }
  }

  return itemId === null
    ? { type: "rowCell", field, rowId, column, ...second }
    : { type: "gridCell", field, itemId, rowId, column, ...second }
}

export type EarlierWarning = StoredPlace &
  Pick<
    AiSuggestion,
    "kind" | "warningKey" | "reason" | "dismissedSentence" | "state"
  >

// Which warning a stored one is, or none for a note or a suggestion.
export const storedIdentity = (stored: EarlierWarning): string | undefined =>
  stored.kind !== null && stored.warningKey !== null
    ? warningIdentity({
        kind: stored.kind,
        place: placeOf(stored),
        key: stored.warningKey,
      })
    : undefined

// The warnings a check reports: all but those dismissed while they said the same. `earlier`
// has the oldest first.
export function reportedWarnings(
  found: readonly ScreenWarning[],
  earlier: readonly EarlierWarning[]
): ScreenWarning[] {
  const latest = new Map(earlier.map((each) => [storedIdentity(each), each]))

  return found.filter((warning) => {
    const last = latest.get(warningIdentity(warning))

    return (
      last?.state !== "rejected" ||
      (last.dismissedSentence ?? last.reason) !== warning.sentence
    )
  })
}

const linesOf = (entries: readonly SentEntry[]) =>
  entries.flatMap(({ label, value }) => {
    const sent = onOneLine(value)

    return sent === "" ? [] : [`[${label}] ${sent}`]
  })

// The results and limits as they are sent. Their numbers are known, and no quote rests on
// them.
export function workedPartsOf({
  results = [],
  limits = [],
}: AlsoSent): string[] {
  const tables = results.flatMap(({ title, rows }) => {
    const blocks = rows.flatMap(({ heading, entries }) => {
      const lines = linesOf(entries)

      return lines.length > 0
        ? [`### ${onOneLine(heading)}\n${lines.join("\n")}`]
        : []
    })

    return blocks.length > 0 ? [`## ${title}\n${blocks.join("\n\n")}`] : []
  })

  const limitLines = linesOf(limits)

  return [
    ...(tables.length > 0
      ? [partOf("worked_results", tables.join("\n\n"))]
      : []),
    ...(limitLines.length > 0
      ? [partOf("project_limits", limitLines.join("\n"))]
      : []),
  ]
}

// Two warnings of different kinds may have one key, such as the ID of a row that fails
// twice. The next ones get a letter, as a number would be one the AI may then use.
function unusedKey(key: string, used: ReadonlySet<string>): string {
  let next = key

  for (let at = 2; used.has(next); at++) {
    next = `${key}-${"b".repeat(at - 1)}`
  }

  return next
}

export type AskedWarnings = {
  // The list the AI gets, or "" when no warning wants its advice.
  text: string
  // The key the AI knows each by, and what it was about, both by its identity.
  asked: ReadonlyMap<
    string,
    { key: string; sentence: string; held: SuggestedCells }
  >
  // Every number and ID that was sent.
  known: readonly Tokens[]
}

export function askedWarnings(
  warnings: readonly ScreenWarning[],
  {
    kinds,
    material,
    values,
    tool,
  }: {
    kinds: ResolvedScreenAiCheck["kinds"]
    material: Pick<ScreenMaterial, "sentTexts" | "labels" | "workedParts">
    values: JsonObject
    tool: ToolDefinition
  }
): AskedWarnings {
  const used = new Set<string>()

  const asked = new Map<
    string,
    { key: string; sentence: string; held: SuggestedCells }
  >()

  const lines: string[] = []

  for (const warning of warnings) {
    const kind = kinds[warning.kind]

    if (warning.noAiAdvice || !kind) {
      continue
    }

    const { sentence } = warning
    const key = unusedKey(onOneLine(warning.key), used)

    used.add(key)
    asked.set(warningIdentity(warning), {
      key,
      sentence,
      held: watchedCellsOf(warning, values, tool),
    })
    lines.push(`[${key}] ${kind.name}: ${onOneLine(sentence)}`)
  }

  return {
    text: lines.length > 0 ? partOf("warnings", lines.join("\n")) : "",
    asked,
    known: [
      ...material.sentTexts,
      ...material.labels,
      ...material.workedParts,
      ...lines,
    ].map(tokensOf),
  }
}

// The advice as it may be shown, or none where the app's own takes its place.
export function checkedAdvice(
  raw: string | null,
  {
    known,
    refusedWords = [],
  }: { known: readonly Tokens[]; refusedWords?: readonly string[] }
): string | null {
  const advice = (raw ?? "").trim()

  return advice !== "" &&
    advice.length <= LONGEST_ADVICE &&
    isBackedBy(advice, known) &&
    !hasRefusedWord(advice, [...wordsNoAdviceHas, ...refusedWords])
    ? advice
    : null
}

// The warnings as they are stored, each with its advice. `warnings` are those of the
// answers as they are now: somebody may have typed while the AI read, and its advice is
// about what it was sent.
export function checkedWarnings(
  answer: readonly WarningAdvice[],
  {
    warnings,
    asked: { asked, known },
    refusedWords,
    values,
    tool,
  }: {
    warnings: readonly ScreenWarning[]
    asked: AskedWarnings
    refusedWords?: readonly string[]
    values: JsonObject
    tool: ToolDefinition
  }
) {
  const first = new Map<string, string | null>()

  for (const { key, advice } of answer) {
    if (!first.has(key.trim())) {
      first.set(key.trim(), advice)
    }
  }

  return warnings.map((warning) => {
    const held = watchedCellsOf(warning, values, tool)
    const about = asked.get(warningIdentity(warning))

    const isSame =
      !warning.noAiAdvice &&
      about?.sentence === warning.sentence &&
      sameCells(about.held, held)

    return {
      ...columnsOf(warning),
      kind: warning.kind,
      mode: "note" as const,
      source: "app" as const,
      warningKey: warning.key,
      reason: warning.sentence,
      advice: isSame
        ? checkedAdvice(first.get(about.key) ?? null, { known, refusedWords })
        : null,
      cells: {},
      held,
      quote: "",
    }
  })
}

// Whether a note of the AI's own is at the cell of a warning of its kind, whatever second
// row either names.
export const isAtWarning = (
  note: {
    kind: string
    tableKey: string
    rowId: string | null
    itemId?: string
    held: SuggestedCells
  },
  warnings: readonly ScreenWarning[]
): boolean =>
  warnings.some(
    ({ kind, place }) =>
      kind === note.kind &&
      place.type !== "table" &&
      (place.type === "gridCell" ? place.itemId : undefined) === note.itemId &&
      place.field === note.tableKey &&
      place.rowId === note.rowId &&
      place.column in note.held
  )
