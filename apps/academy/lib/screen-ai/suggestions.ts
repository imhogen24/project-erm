import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { waitingId } from "@imhogen/engine/fields/kept-ids"
import {
  itemLabel,
  letterOf,
  listItems,
  listItemsOfText,
  partIsBlank,
  textPartOf,
  type ListColumn,
  type ListItem,
} from "@imhogen/engine/fields/list-cell"
import { z } from "zod"

import type { AiSuggestionSort, SuggestedCells } from "@/db/ai-lists"
import { tableOf } from "@/lib/gate"

export type { JsonObject }

// Client-safe types and pure helpers for screen AI suggestions. Knows nothing of any
// specific workbook: every rule comes from the suggestion metadata built by the server.

const text = z.string().catch("")

export const screenTextIn = (row: JsonObject, column: string) =>
  text.parse(row[column]).trim()

// Reads a list cell whether held as an array (saved payload) or JSON string (form state).
export function parseListCell(raw: JsonValue | undefined): ListItem[] {
  const asText = z.string().safeParse(raw)

  return asText.success ? listItemsOfText(asText.data) : listItems.parse(raw)
}

// Normalized text for comparing quotes and checking duplicates.
export const plainText = (value: string) =>
  value.replace(/\s+/g, " ").trim().toLowerCase()

// Two texts match when they differ only in capitals, repeated spaces or a trailing dot.
export const sameWords = (one: string, other: string) => {
  const words = (value: string) => plainText(value).replace(/ ?\.$/, "")

  return words(one) === words(other)
}

export const screenSuggestionMessages = {
  notSaved: "Your latest changes are not saved yet.",
  nothingWritten: "Fill in the screen before checking it with AI.",
  nothingToPointOut: "Nothing to point out.",
  onlyStudents: "Only a student on the project can do this.",
  rowChanged: "This row was changed since.",
  rowRemoved: "This row was removed.",
  alreadyThere: "This is there already.",
  phaseShut: "This phase is not open.",
  stale: "Someone else saved this screen. Reload to see their changes.",
  failed: "The suggestions could not be made. Try again.",
  cannotAcceptNote: "A note cannot be accepted.",
}

export type ShownAdditionMeta =
  | {
      target: "list"
      part: string
      itemName: string
      labels: ListColumn["labels"]
    }
  | {
      target: "table"
      firstColumn: string
      columns: { key: string; label: string; required: boolean }[]
      trackParents?: { parentTable: string; parentNameColumn: string }
    }

export type ShownScreenSuggestion = {
  id: string
  sort: AiSuggestionSort
  kind: string
  kindLabel: string
  tableKey: string
  tableLabel: string
  rowId: string | null
  columnKey: string | null
  columnLabel: string | null
  cells: SuggestedCells
  held: SuggestedCells
  why: string
  quote: string
  optionTexts: string[] | null
  // The text part key when columnKey is a list column (used for notes and additions).
  listPart?: string
  listLabels?: ListColumn["labels"]
  listItemName?: string
  addition?: ShownAdditionMeta
  changeColumns?: { key: string; label: string }[]
}

export const screenSuggestionsPath = (projectId: string, toolId: string) =>
  `/api/projects/${projectId}/tools/${encodeURIComponent(toolId)}/suggestions`

export type AskedScreenSuggestions =
  | { status: "done"; count: number; suggestions: ShownScreenSuggestion[] }
  | { status: "refused"; message: string }

export type ScreenDecideResult =
  | {
      status: "saved"
      suggestions: ShownScreenSuggestion[]
      recordId?: string
      updatedAt?: string
      values?: JsonObject
    }
  | { status: "refused"; message: string; isStale?: boolean }

export type ListSlot = { index: number; letter: string }

// First empty item slot in a list cell, or the end. The letter is worked out live as
// the box is shown and never stored.
export function listNextSlot(
  items: readonly ListItem[],
  part: string,
  labels: ListColumn["labels"] = "letters"
): ListSlot {
  const blank = items.findIndex((item) => partIsBlank(item[part]))
  const index = blank >= 0 ? blank : items.length

  return {
    index,
    letter:
      labels === "numbers"
        ? itemLabel(undefined, index, "numbers")
        : letterOf(index),
  }
}

export function rowById(
  values: JsonObject,
  tableKey: string,
  rowId: string
): { row: JsonObject; index: number } | undefined {
  const rows = tableOf(values, tableKey)
  const index = rows.findIndex((row) => screenTextIn(row, "id") === rowId)

  return index >= 0 ? { row: rows[index]!, index } : undefined
}

// Current letters and indices of list options referenced by a note. Returns undefined if
// the row or any referenced option text is gone.
export function resolvedOptionLetters(
  suggestion: Pick<
    ShownScreenSuggestion,
    | "tableKey"
    | "rowId"
    | "columnKey"
    | "optionTexts"
    | "listPart"
    | "listLabels"
  >,
  values: JsonObject
): { index: number; letter: string; text: string }[] | undefined {
  if (
    !suggestion.rowId ||
    !suggestion.columnKey ||
    !suggestion.optionTexts ||
    suggestion.optionTexts.length === 0
  ) {
    return undefined
  }

  const found = rowById(values, suggestion.tableKey, suggestion.rowId)

  if (!found) {
    return undefined
  }

  const part = suggestion.listPart ?? "solution"
  const labels = suggestion.listLabels ?? "letters"
  const items = parseListCell(found.row[suggestion.columnKey])
  const resolved: { index: number; letter: string; text: string }[] = []

  for (const wanted of suggestion.optionTexts) {
    const trimmed = wanted.trim()

    const exact = items.findIndex(
      (item) => textPartOf(item, part).trim() === trimmed
    )

    // One that differs only as `sameWords` allows is the same text to the checks too.
    const index =
      exact >= 0
        ? exact
        : items.findIndex((item) => sameWords(textPartOf(item, part), trimmed))

    if (index < 0) {
      return undefined
    }

    resolved.push({
      index,
      letter:
        labels === "numbers"
          ? itemLabel(undefined, index, "numbers")
          : letterOf(index),
      text: textPartOf(items[index]!, part).trim(),
    })
  }

  return resolved
}

// Whether a pending note still applies to the screen as it is now. A note about an
// option goes as soon as that text is no longer in the row; a note about a cell goes
// when the row is gone or the cell changed.
export function isNoteActive(
  suggestion: Pick<
    ShownScreenSuggestion,
    | "sort"
    | "tableKey"
    | "rowId"
    | "columnKey"
    | "held"
    | "optionTexts"
    | "listPart"
    | "listLabels"
  >,
  values: JsonObject
): boolean {
  if (suggestion.sort !== "note") {
    return true
  }

  if (suggestion.rowId === null) {
    return true
  }

  const found = rowById(values, suggestion.tableKey, suggestion.rowId)

  if (!found) {
    return false
  }

  if (suggestion.optionTexts && suggestion.optionTexts.length > 0) {
    return resolvedOptionLetters(suggestion, values) !== undefined
  }

  // As the checks compare it: they give no second note about the same words.
  return Object.entries(suggestion.held).every(([column, was]) =>
    sameWords(screenTextIn(found.row, column), was)
  )
}

// Why a change or addition cannot be accepted against `values`. Used both live in the
// box as the student types and on the server inside the accept transaction.
export function whyNotAcceptScreen(
  suggestion: Pick<
    ShownScreenSuggestion,
    "sort" | "tableKey" | "rowId" | "columnKey" | "cells" | "held" | "addition"
  >,
  values: JsonObject
): string | undefined {
  if (suggestion.sort === "note") {
    return screenSuggestionMessages.cannotAcceptNote
  }

  if (suggestion.sort === "change") {
    if (suggestion.rowId === null) {
      return undefined
    }

    const found = rowById(values, suggestion.tableKey, suggestion.rowId)

    if (!found) {
      return screenSuggestionMessages.rowRemoved
    }

    const alreadySame = Object.entries(suggestion.cells).every(
      ([column, proposed]) =>
        sameWords(screenTextIn(found.row, column), proposed)
    )

    if (alreadySame) {
      return screenSuggestionMessages.alreadyThere
    }

    const unchanged = Object.entries(suggestion.held).every(
      ([column, was]) => screenTextIn(found.row, column) === was
    )

    return unchanged ? undefined : screenSuggestionMessages.rowChanged
  }

  // Addition
  const meta = suggestion.addition

  if (!meta) {
    return screenSuggestionMessages.rowRemoved
  }

  if (meta.target === "list") {
    if (!suggestion.rowId || !suggestion.columnKey) {
      return screenSuggestionMessages.rowRemoved
    }

    const found = rowById(values, suggestion.tableKey, suggestion.rowId)

    if (!found) {
      return screenSuggestionMessages.rowRemoved
    }

    const unchanged = Object.entries(suggestion.held).every(
      ([column, was]) => screenTextIn(found.row, column) === was
    )

    if (!unchanged) {
      return screenSuggestionMessages.rowChanged
    }

    const proposed = suggestion.cells[meta.part] ?? ""
    const items = parseListCell(found.row[suggestion.columnKey])

    const duplicate = items.some((item) =>
      sameWords(textPartOf(item, meta.part), proposed)
    )

    return duplicate ? screenSuggestionMessages.alreadyThere : undefined
  }

  // Table row addition
  if (meta.trackParents) {
    const { parentTable, parentNameColumn } = meta.trackParents

    for (const [parentId, expectedName] of Object.entries(suggestion.held)) {
      const parent = rowById(values, parentTable, parentId)

      if (!parent) {
        return screenSuggestionMessages.rowRemoved
      }

      if (screenTextIn(parent.row, parentNameColumn) !== expectedName) {
        return screenSuggestionMessages.rowChanged
      }
    }
  }

  const firstText = suggestion.cells[meta.firstColumn] ?? ""
  const rows = tableOf(values, suggestion.tableKey)

  const duplicate = rows.some((row) =>
    sameWords(screenTextIn(row, meta.firstColumn), firstText)
  )

  return duplicate ? screenSuggestionMessages.alreadyThere : undefined
}

export type AppliedSuggestion = { values: JsonObject; acceptedRow: string }

// Applies a change or addition to `values` as if a student had typed it, without mutating
// `values`. New rows carry a `waitingId()` stand-in so `saveScreen` assigns the next ID.
export function applyScreenSuggestion(
  values: JsonObject,
  suggestion: Pick<
    ShownScreenSuggestion,
    "sort" | "tableKey" | "rowId" | "columnKey" | "cells" | "addition"
  >
): AppliedSuggestion {
  const rows = tableOf(values, suggestion.tableKey)

  if (suggestion.sort === "change") {
    const rowId = suggestion.rowId!

    return {
      values: {
        ...values,
        [suggestion.tableKey]: rows.map((row) =>
          screenTextIn(row, "id") === rowId
            ? { ...row, ...suggestion.cells }
            : row
        ),
      },
      acceptedRow: rowId,
    }
  }

  const meta = suggestion.addition!

  if (meta.target === "list") {
    const rowId = suggestion.rowId!
    const columnKey = suggestion.columnKey!
    let placedLetter = "A"

    const nextRows = rows.map((row) => {
      if (screenTextIn(row, "id") !== rowId) {
        return row
      }

      const items = parseListCell(row[columnKey])
      const { index, letter } = listNextSlot(items, meta.part, meta.labels)

      placedLetter = letter

      const nextItems =
        index < items.length
          ? items.map((item, at) =>
              at === index ? { ...item, ...suggestion.cells } : item
            )
          : [...items, { ...suggestion.cells }]

      return { ...row, [columnKey]: nextItems }
    })

    return {
      values: { ...values, [suggestion.tableKey]: nextRows },
      acceptedRow: `${rowId}:${placedLetter}`,
    }
  }

  // Table row addition: goes to the end and gets the next ID from saveScreen.
  const nextRows = [...rows, { id: waitingId(), ...suggestion.cells }]

  return {
    values: { ...values, [suggestion.tableKey]: nextRows },
    // Replaced by the server with the real assigned ID returned by saveScreen.
    acceptedRow: "",
  }
}
