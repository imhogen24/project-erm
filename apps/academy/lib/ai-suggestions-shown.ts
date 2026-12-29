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

import type { AiSuggestionMode, SuggestedCells } from "@/db/ai-lists"
import { secondRowKey } from "@/lib/ai-check"
import { tableOf } from "@/lib/gate"

export type { JsonObject }

// The suggestions of a screen check as the page shows and applies them: pure, for the
// browser and the server. Knows no workbook: what a suggestion is about comes with it
// (server/ai-check/shown.ts).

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
  nothingToPointOut: "Nothing to point out.",
  rowChanged: "This row was changed since.",
  rowRemoved: "This row was removed.",
  alreadyThere: "This is there already.",
  cannotAcceptNote: "A note cannot be accepted.",
}

export type ShownAdditionMeta =
  | {
      to: "list"
      part: string
      itemName: string
      labels: ListColumn["labels"]
    }
  | {
      to: "table"
      firstColumn: string
      columns: { key: string; label: string; required: boolean }[]
      parents?: { table: string; nameColumn: string }
    }

export type ShownScreenSuggestion = {
  id: string
  mode: AiSuggestionMode
  kind: string
  kindLabel: string
  tableKey: string
  tableLabel: string
  rowId: string | null
  columnKey: string | null
  columnLabel: string | null
  cells: SuggestedCells
  held: SuggestedCells
  reason: string
  quote: string
  // The items of a list a note is about, by their texts.
  itemTexts: string[]
  // The text part of an item, where the column holds a list.
  listPart?: string
  listLabels?: ListColumn["labels"]
  listItemName?: string
  addition?: ShownAdditionMeta
  changeColumns?: { key: string; label: string }[]
}

export type ScreenDecideResult =
  | {
      status: "saved"
      suggestions: ShownScreenSuggestion[]
      recordId?: string
      updatedAt?: string
      values?: JsonObject
    }
  | { status: "refused"; message: string; isStale?: boolean }

export type WaitingScreenSuggestions =
  | { status: "read"; suggestions: ShownScreenSuggestion[] }
  | { status: "refused"; message: string }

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
    "tableKey" | "rowId" | "columnKey" | "itemTexts" | "listPart" | "listLabels"
  >,
  values: JsonObject
): { index: number; letter: string; text: string }[] | undefined {
  if (
    !suggestion.rowId ||
    !suggestion.columnKey ||
    !suggestion.listPart ||
    suggestion.itemTexts.length === 0
  ) {
    return undefined
  }

  const found = rowById(values, suggestion.tableKey, suggestion.rowId)

  if (!found) {
    return undefined
  }

  const part = suggestion.listPart
  const labels = suggestion.listLabels ?? "letters"
  const items = parseListCell(found.row[suggestion.columnKey])
  const resolved: { index: number; letter: string; text: string }[] = []

  for (const wanted of suggestion.itemTexts) {
    // Exactly, as the checks compare it: once a note is hidden, a new one may come.
    const index = items.findIndex(
      (item) => textPartOf(item, part).trim() === wanted
    )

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

  return resolved.toSorted((one, other) => one.index - other.index)
}

// Whether a pending note still applies to the screen as it is now. A note about an
// option goes as soon as that text is no longer in the row; a note about a cell goes
// when the row is gone or the cell changed.
export function isNoteActive(
  suggestion: Pick<
    ShownScreenSuggestion,
    | "mode"
    | "tableKey"
    | "rowId"
    | "columnKey"
    | "held"
    | "itemTexts"
    | "listPart"
    | "listLabels"
  >,
  values: JsonObject
): boolean {
  if (suggestion.mode !== "note") {
    return true
  }

  if (suggestion.rowId === null) {
    return true
  }

  const found = rowById(values, suggestion.tableKey, suggestion.rowId)

  if (!found) {
    return false
  }

  if (suggestion.itemTexts.length > 0) {
    return resolvedOptionLetters(suggestion, values) !== undefined
  }

  // Exactly, as the checks compare it: once a note is hidden, a new one may come.
  return Object.entries(suggestion.held).every(
    ([column, was]) =>
      column.startsWith(secondRowKey("")) ||
      screenTextIn(found.row, column) === was
  )
}

// Why a change or addition cannot be accepted against `values`. Used both live in the
// box as the student types and on the server inside the accept transaction.
export function whyNotAcceptScreen(
  suggestion: Pick<
    ShownScreenSuggestion,
    "mode" | "tableKey" | "rowId" | "columnKey" | "cells" | "held" | "addition"
  >,
  values: JsonObject
): string | undefined {
  if (suggestion.mode === "note") {
    return screenSuggestionMessages.cannotAcceptNote
  }

  if (suggestion.mode === "change") {
    if (suggestion.rowId === null) {
      return screenSuggestionMessages.rowRemoved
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

  if (meta.to === "list") {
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

    const proposed = suggestion.cells[suggestion.columnKey] ?? ""
    const items = parseListCell(found.row[suggestion.columnKey])

    const duplicate = items.some((item) =>
      sameWords(textPartOf(item, meta.part), proposed)
    )

    return duplicate ? screenSuggestionMessages.alreadyThere : undefined
  }

  // Table row addition
  if (meta.parents) {
    const { table, nameColumn } = meta.parents

    for (const [parentId, expectedName] of Object.entries(suggestion.held)) {
      const parent = rowById(values, table, parentId)

      if (!parent) {
        return screenSuggestionMessages.rowRemoved
      }

      if (screenTextIn(parent.row, nameColumn) !== expectedName) {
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
    "mode" | "tableKey" | "rowId" | "columnKey" | "cells" | "addition"
  >
): AppliedSuggestion {
  const rows = tableOf(values, suggestion.tableKey)

  if (suggestion.mode === "change") {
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

  if (meta.to === "list") {
    const rowId = suggestion.rowId!
    const columnKey = suggestion.columnKey!
    const added = { [meta.part]: suggestion.cells[columnKey] ?? "" }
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
              at === index ? { ...item, ...added } : item
            )
          : [...items, added]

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
