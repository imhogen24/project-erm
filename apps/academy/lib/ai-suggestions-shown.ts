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

import type { SuggestedCells } from "@/db/ai-lists"
import {
  otherHeldKey,
  linkedCellOf,
  secondRowKey,
  type NotedItems,
  type ScreenProposal,
  type ShownScreenNote,
  type ShownScreenProposal,
  type StoredScreenAiEntry,
} from "@/lib/ai-check"
import { tableOf, type GateWork } from "@/lib/gate"

// What a screen check proposes and notes, as the page shows and applies it: pure, for the
// browser and the server. Knows no workbook: what a suggestion is about comes with it
// (server/ai-check/proposals.ts). The warnings of the app are in ai-warnings.ts.

// A saved number is one, and a typed one is a text.
const single = z.union([z.string(), z.number().transform(String)]).catch("")

export const screenTextIn = (row: JsonObject, column: string) =>
  single.parse(row[column]).trim()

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
  rowChanged: "This row was changed since.",
  rowRemoved: "This row was removed.",
  // A field outside a table.
  answerChanged: "This answer was changed since.",
  // The row a changed link would name.
  linkGone: "The row it names was removed.",
  alreadyThere: "This is there already.",
  cannotAcceptNote: "A note cannot be accepted.",
}

const letterAt = (index: number, labels: ListColumn["labels"]) =>
  labels === "numbers"
    ? itemLabel(undefined, index, "numbers")
    : letterOf(index)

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
    letter: letterAt(index, labels),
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

export type FoundItem = { index: number; letter: string; text: string }

// Where the items of a note are now, with their letters, or none once one of them is gone.
export function notedItemsIn(
  { texts, part, labels }: Omit<NotedItems, "itemName">,
  cell: JsonValue | undefined
): FoundItem[] | undefined {
  const items = parseListCell(cell)
  const found: FoundItem[] = []

  for (const wanted of texts) {
    // Exactly, as the checks compare it: once a note is hidden, a new one may come.
    const index = items.findIndex(
      (item) => textPartOf(item, part).trim() === wanted
    )

    if (index < 0) {
      return undefined
    }

    found.push({ index, letter: letterAt(index, labels), text: wanted })
  }

  return found.toSorted((one, other) => one.index - other.index)
}

const second = secondRowKey("")

const otherScreen = otherHeldKey("")

// Whether the cells a suggestion is about hold what the AI read, and those of its second
// row too. Exactly, as the checks compare it: once a note is hidden, a new one may come.
// What it rests on from another screen is judged on the server, at the next check.
const holdsStill = (
  held: SuggestedCells,
  row: JsonObject,
  secondRow: JsonObject | undefined
) =>
  Object.entries(held).every(
    ([key, was]) =>
      key.startsWith(otherScreen) ||
      (key.startsWith(second)
        ? secondRow !== undefined &&
          screenTextIn(secondRow, key.slice(second.length)) === was
        : screenTextIn(row, key) === was)
  )

type Records = GateWork["records"]

// Whether the row on another screen that a note rests on still says what the AI read. A
// screen that is not among the records says nothing.
function holdsElsewhere(
  held: SuggestedCells,
  row: JsonObject,
  records: Records
) {
  return Object.entries(held).every(([key, was]) => {
    const to = linkedCellOf(key)
    const screen = to && records[to.toolId]

    if (!to || !screen) {
      return true
    }

    const picked = rowById(screen, to.table, screenTextIn(row, to.cell))

    return picked !== undefined && screenTextIn(picked.row, to.column) === was
  })
}

type StoredNote = Extract<StoredScreenAiEntry, { entryKind: "note" }>

// Whether a waiting note still applies to its row as it is now. One about the items of a
// list goes as soon as one of the texts does, and one about a cell once the cell changed.
// For a field outside a table, `row` is the answers of the screen. `records` are those of
// the screens around it, for a note that rests on a row of one.
export function isNoteActive(
  { place, held = {}, items }: Pick<StoredNote, "place" | "held" | "items">,
  row: JsonObject | undefined,
  secondRow?: JsonObject,
  records: Records = {}
): boolean {
  if (place.type === "gridCell") {
    return true
  }

  if (!row) {
    return false
  }

  if (items && place.type === "rowCell") {
    return notedItemsIn(items, row[place.column]) !== undefined
  }

  const own = Object.fromEntries(
    Object.entries(held).filter(([key]) => !linkedCellOf(key))
  )

  return holdsStill(own, row, secondRow) && holdsElsewhere(held, row, records)
}

const capitalised = (word: string) =>
  `${word.charAt(0).toUpperCase()}${word.slice(1)}`

// What the box shows of a note about items of a list, with their letters of now.
export function shownItems(
  { place, items }: Pick<StoredNote, "place" | "items">,
  row: JsonObject | undefined
): Pick<ShownScreenNote, "about" | "item"> & { whereLabel?: string } {
  if (!items || place.type !== "rowCell") {
    return {}
  }

  const found = notedItemsIn(items, row?.[place.column]) ?? []
  const one = capitalised(items.itemName)
  const label = found.length > 1 ? `${one}s` : one
  const letters = found.map(({ letter }) => letter).join(" and ")

  return {
    whereLabel: `${place.rowId}, ${label} ${letters}`,
    about: {
      label,
      texts: found.map(({ letter, text }) => `${one} ${letter}: ${text}`),
    },
    ...(found[0] && { item: { index: found[0].index, part: items.part } }),
  }
}

// What the box shows of a proposal for the answers as they are typed.
export function shownProposal(
  proposal: ScreenProposal,
  values: JsonObject
): Pick<ShownScreenProposal, "gives" | "stop" | "item"> {
  const { addition, cells, held, columns, tableKey, rowId, columnKey } =
    proposal

  const stop = whyNotAcceptScreen(proposal, values)

  if (addition?.to === "list" && rowId && columnKey) {
    const row = rowById(values, tableKey, rowId)?.row
    const { part, itemName, labels } = addition

    const { index, letter } = listNextSlot(
      parseListCell(row?.[columnKey]),
      part,
      labels
    )

    return {
      gives: [
        {
          label: `New ${itemName}`,
          text: `${capitalised(itemName)} ${letter}: ${cells[columnKey] ?? ""}`,
        },
      ],
      stop,
      item: { index, part },
    }
  }

  return {
    gives: columns.map(({ key, label }) => ({
      label,
      text: cells[key] ?? "",
      ...(!addition && { was: held[key] ?? "" }),
    })),
    stop,
  }
}

// Why a change or addition cannot be accepted against `values`. Used both live in the
// box as the student types and on the server inside the accept transaction.
export function whyNotAcceptScreen(
  suggestion: ScreenProposal,
  values: JsonObject
): string | undefined {
  if (suggestion.mode === "note") {
    return screenSuggestionMessages.cannotAcceptNote
  }

  if (suggestion.mode === "change") {
    const { tableKey, rowId, secondRowId } = suggestion
    const isField = tableKey === ""

    const rowOf = (id: string | null | undefined) =>
      id ? rowById(values, tableKey, id)?.row : undefined

    const row = isField ? values : rowOf(rowId)
    const secondRow = rowOf(secondRowId)

    if (!row || (secondRowId && !secondRow)) {
      return screenSuggestionMessages.rowRemoved
    }

    // First, as a change may give the same letters in other capitals, such as mW for MW.
    if (holdsStill(suggestion.held, row, secondRow)) {
      return undefined
    }

    const alreadySame = Object.entries(suggestion.cells).every(
      ([column, proposed]) => sameWords(screenTextIn(row, column), proposed)
    )

    if (alreadySame) {
      return screenSuggestionMessages.alreadyThere
    }

    return isField
      ? screenSuggestionMessages.answerChanged
      : screenSuggestionMessages.rowChanged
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

export type AppliedSuggestion = {
  values: JsonObject
  // None for a field outside a table.
  acceptedRow: string | null
}

// Applies a change or addition to `values` as if a student had typed it, without mutating
// `values`. New rows carry a `waitingId()` stand-in so `saveScreen` assigns the next ID.
export function applyScreenSuggestion(
  values: JsonObject,
  suggestion: ScreenProposal
): AppliedSuggestion {
  if (suggestion.tableKey === "") {
    return { values: { ...values, ...suggestion.cells }, acceptedRow: null }
  }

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
