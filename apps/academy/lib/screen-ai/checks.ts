import type { JsonObject } from "@imhogen/engine/db/schema"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import type { SuggestedCells, WarningPlace } from "@/db/ai-lists"
import type { Around } from "@/lib/live-values"

import { extractNumbers, type BuiltScreenMaterial } from "./material"
import type { ScreenAiRules, ScreenWarning } from "./types"
import {
  isOnScreen,
  sameCell,
  samePlace,
  warningIdentity,
  watchedCellsOf,
} from "./warnings"

// Pure checks on what the AI returns for a screen. Nothing the AI says is trusted:
// every piece of advice and every note is verified before anything is stored.

export const MAX_ADVICE_LENGTH = 300

export const GLOBAL_REFUSED_WORDS = [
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

export type RawScreenAiAnswer = {
  advice: readonly { key: string; advice: string | null }[]
  notes: readonly {
    kind: string
    field: string
    row: string | null
    column: string | null
    item: string | null
    secondField: string | null
    secondRow: string | null
    why: string | null
    quote: string
  }[]
  suggestions: readonly {
    field: string
    row: string | null
    column: string
    value: string
    why: string | null
    quote: string
  }[]
}

export type CheckedWarningToStore = {
  entryKind: "warning"
  kind: string
  warningKey: string
  place: WarningPlace
  tableKey: string
  rowId: string | null
  sentence: string
  // Null means the app's own advice is shown.
  advice: string | null
  held: SuggestedCells
  cells: SuggestedCells
  quote: string
}

export type CheckedNoteToStore = {
  entryKind: "note"
  kind: string
  place: WarningPlace
  tableKey: string
  rowId: string | null
  sentence: string
  held: SuggestedCells
  cells: SuggestedCells
  quote: string
}

const escapeRegex = (word: string) =>
  word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

// Whole-word case-insensitive match.
export function hasRefusedWord(
  text: string,
  words: readonly string[]
): boolean {
  return words.some((word) => {
    const pattern = new RegExp(
      `(?<![\\p{L}\\p{N}_])${escapeRegex(word)}(?![\\p{L}\\p{N}_])`,
      "iu"
    )

    return pattern.test(text)
  })
}

export function hasUnknownNumber(
  text: string,
  knownNumbers: ReadonlySet<string>
): boolean {
  return extractNumbers(text).some((number) => !knownNumbers.has(number))
}

const plain = (text: string) => text.replace(/\s+/g, " ").trim().toLowerCase()

function isQuotedFromStudent(
  quote: string,
  studentText: readonly string[]
): boolean {
  const trimmed = quote.trim()

  if (!/[\p{L}\p{N}]/u.test(trimmed)) {
    return false
  }

  const target = plain(trimmed)

  return studentText.some((written) => plain(written).includes(target))
}

// Checks a piece of advice or a note's Why. Returns the trimmed string when allowed,
// or null when refused (empty, >300 chars, unknown number, or refused whole word).
export function checkTextAgainstRules(
  raw: string | null | undefined,
  {
    knownNumbers,
    refusedWords = [],
  }: {
    knownNumbers: ReadonlySet<string>
    refusedWords?: readonly string[]
  }
): string | null {
  const trimmed = (raw ?? "").trim()

  if (trimmed.length === 0 || trimmed.length > MAX_ADVICE_LENGTH) {
    return null
  }

  if (hasUnknownNumber(trimmed, knownNumbers)) {
    return null
  }

  if (hasRefusedWord(trimmed, GLOBAL_REFUSED_WORDS)) {
    return null
  }

  if (refusedWords.length > 0 && hasRefusedWord(trimmed, refusedWords)) {
    return null
  }

  return trimmed
}

function placeOfRawNote(
  raw: RawScreenAiAnswer["notes"][number]
): WarningPlace | undefined {
  const field = raw.field.trim()

  if (field === "") {
    return undefined
  }

  const secondField = raw.secondField?.trim() ?? ""
  const secondRow = raw.secondRow?.trim() ?? ""

  const second =
    secondField !== "" && secondRow !== ""
      ? { secondRow: { field: secondField, rowId: secondRow } }
      : {}

  const item = raw.item?.trim() ?? ""
  const row = raw.row?.trim() ?? ""
  const column = raw.column?.trim() ?? ""

  if (item !== "" && row !== "" && column !== "") {
    return {
      type: "gridCell",
      field,
      itemId: item,
      rowId: row,
      column,
      ...second,
    }
  }

  if (row !== "" && column !== "") {
    return { type: "rowCell", field, rowId: row, column, ...second }
  }

  return { type: "table", field, ...second }
}

export type EarlierScreenEntry = {
  entryKind: "suggestion" | "note" | "warning"
  kind: string | null
  warningKey: string | null
  placeData: WarningPlace | null
  sentence: string | null
  // What a warning said as it was dismissed, once its numbers had changed.
  dismissedSentence?: string | null
  quote: string
  state: "pending" | "accepted" | "rejected" | "dismissed" | "lapsed"
}

// Filters current app-worked warnings to those that should be reported on this check.
// A dismissed warning stays away while its sentence is the same, and comes back when
// its sentence is different.
export function activeWarningsForCheck(
  currentWarnings: readonly ScreenWarning[],
  earlier: readonly EarlierScreenEntry[]
): ScreenWarning[] {
  // Latest entry per warning identity (earlier is ordered oldest first).
  const latestByIdentity = new Map<string, EarlierScreenEntry>()

  for (const entry of earlier) {
    if (
      entry.entryKind === "warning" &&
      entry.kind &&
      entry.placeData &&
      entry.warningKey
    ) {
      latestByIdentity.set(
        warningIdentity({
          kind: entry.kind,
          place: entry.placeData,
          key: entry.warningKey,
        }),
        entry
      )
    }
  }

  return currentWarnings.filter((warning) => {
    const latest = latestByIdentity.get(warningIdentity(warning))

    if (
      latest &&
      latest.state === "dismissed" &&
      (latest.dismissedSentence ?? latest.sentence) === warning.sentence
    ) {
      return false
    }

    return true
  })
}

export function checkedScreenAnswer(
  answer: RawScreenAiAnswer,
  {
    rules,
    material,
    allCurrentWarnings,
    activeWarnings,
    values,
    around,
    tool,
    earlier,
  }: {
    rules: ScreenAiRules
    material: BuiltScreenMaterial
    // All failing warnings currently found by the app (used to drop colliding AI notes).
    allCurrentWarnings: readonly ScreenWarning[]
    // Warnings being reported by this check (excluding unchanged dismissed warnings).
    activeWarnings: readonly ScreenWarning[]
    values: JsonObject
    around: Around
    tool: ToolDefinition
    earlier: readonly EarlierScreenEntry[]
  }
) {
  const refusedWords = rules.refusedWords ?? []

  const wantedKeys = new Set(
    material.warningsForAi.map(({ promptKey }) => promptKey)
  )

  const seenAdviceKeys = new Set<string>()
  const checkedAdviceByPromptKey = new Map<string, string | null>()

  for (const item of answer.advice) {
    const key = item.key.trim()

    // Drop advice for any key not sent (including warnings marked noAiAdvice).
    if (!wantedKeys.has(key)) {
      continue
    }

    // Keep the first piece of advice for a given key.
    if (seenAdviceKeys.has(key)) {
      continue
    }

    seenAdviceKeys.add(key)

    checkedAdviceByPromptKey.set(
      key,
      checkTextAgainstRules(item.advice, {
        knownNumbers: material.knownNumbers,
        refusedWords,
      })
    )
  }

  const warnings: CheckedWarningToStore[] = activeWarnings.map((warning) => {
    const identity = warningIdentity(warning)
    const promptKey = material.promptKeyByIdentity.get(identity)

    const advice =
      warning.noAiAdvice || promptKey === undefined
        ? null
        : (checkedAdviceByPromptKey.get(promptKey) ?? null)

    return {
      entryKind: "warning",
      kind: warning.kind,
      warningKey: warning.key,
      place: warning.place,
      tableKey: warning.place.field,
      rowId: warning.place.type === "table" ? null : warning.place.rowId,
      sentence: warning.sentence,
      advice,
      held: watchedCellsOf(warning, values, tool),
      cells: {},
      quote: "",
    }
  })

  // Notes: only when the screen asks for notes of the AI's own.
  const notes: CheckedNoteToStore[] = []

  if (rules.askNotes && rules.noteKinds && rules.noteKinds.length > 0) {
    const noteKindById = new Map(rules.noteKinds.map((kind) => [kind.id, kind]))
    const keptNotes: { kind: string; place: WarningPlace }[] = []

    for (const raw of answer.notes) {
      const kindDef = noteKindById.get(raw.kind.trim())

      if (!kindDef) {
        continue
      }

      const place = placeOfRawNote(raw)

      if (!place || !isOnScreen(place, tool, values)) {
        continue
      }

      // Quote must come from the students' own text (never worked results or limits).
      if (!isQuotedFromStudent(raw.quote, material.studentText)) {
        continue
      }

      // Drop a note of the AI's own at a cell that has a warning of the same kind, whatever
      // second row either names, or on the same whole table.
      if (
        allCurrentWarnings.some(
          (warning) =>
            warning.kind === kindDef.id &&
            (sameCell(warning.place, place) || samePlace(warning.place, place))
        )
      ) {
        continue
      }

      // One note of a kind at a place in one answer.
      if (
        keptNotes.some(
          (kept) => kept.kind === kindDef.id && samePlace(kept.place, place)
        )
      ) {
        continue
      }

      // The AI words its Why anew each time, so the Why says nothing about whether a note
      // is a new one. One that waits is not joined by another, and a dismissed one stays
      // away for as long as it is about the same words.
      if (
        earlier.some(
          (each) =>
            each.entryKind === "note" &&
            each.kind === kindDef.id &&
            each.placeData !== null &&
            samePlace(each.placeData, place) &&
            (each.state === "pending" ||
              (each.state === "dismissed" &&
                plain(each.quote) === plain(raw.quote)))
        )
      ) {
        continue
      }

      const checkedWhy = checkTextAgainstRules(raw.why, {
        knownNumbers: material.knownNumbers,
        refusedWords,
      })

      const whyRefused = checkedWhy === null
      const why = checkedWhy ?? kindDef.defaultWhy

      const quote = raw.quote.trim()

      if (
        rules.checkNote &&
        !rules.checkNote(
          { kind: kindDef.id, place, why, quote, whyRefused },
          { values, around }
        )
      ) {
        continue
      }

      keptNotes.push({ kind: kindDef.id, place })
      notes.push({
        entryKind: "note",
        kind: kindDef.id,
        place,
        tableKey: place.field,
        rowId: place.type === "table" ? null : place.rowId,
        sentence: why,
        held: {},
        cells: {},
        quote,
      })
    }
  }

  // Value suggestions (answer.suggestions) are never accepted for worked results, limits,
  // or warnings: nothing from answer.suggestions passes through here.
  return { warnings, notes }
}
