import type { JsonObject } from "@imhogen/engine/db/schema"
import { rowKeyColumn } from "@imhogen/engine/fields/comment-rows"
import { gridSourcesOf, itemGridOf } from "@imhogen/engine/fields/item-grid"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { headingOf } from "@imhogen/ui/lib/headings"
import { z } from "zod"

import type { SecondRow, SuggestedCells, WarningPlace } from "@/db/ai-lists"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"

import type {
  ScreenAiRules,
  ScreenWarning,
  ShownScreenAiEntry,
  ShownScreenNote,
  ShownScreenWarning,
  StoredScreenAiEntry,
} from "./types"

// Identity, labels, cell snapshots and live reconciliation of warnings and notes.
// Pure functions shared by both the server and the browser.

function sameSecondRow(a?: SecondRow, b?: SecondRow): boolean {
  if (!a && !b) {
    return true
  }

  return (
    a !== undefined &&
    b !== undefined &&
    a.field === b.field &&
    a.rowId === b.rowId
  )
}

// Whether both are one cell, whatever second row each names. A whole table is no cell.
export function sameCell(a: WarningPlace, b: WarningPlace): boolean {
  if (a.type === "rowCell" && b.type === "rowCell") {
    return a.field === b.field && a.rowId === b.rowId && a.column === b.column
  }

  if (a.type === "gridCell" && b.type === "gridCell") {
    return (
      a.field === b.field &&
      a.itemId === b.itemId &&
      a.rowId === b.rowId &&
      a.column === b.column
    )
  }

  return false
}

export function samePlace(a: WarningPlace, b: WarningPlace): boolean {
  if (!sameSecondRow(a.secondRow, b.secondRow)) {
    return false
  }

  return a.type === "table" && b.type === "table"
    ? a.field === b.field
    : sameCell(a, b)
}

// Kind, place and key together say which warning it is: for dismissing, for keeping its
// advice and for a changed sentence. Several warnings of one kind may stand on one table
// with different keys.
export function warningIdentity({
  kind,
  place,
  key,
}: {
  kind: string
  place: WarningPlace
  key: string
}): string {
  const second = place.secondRow
    ? `|2:${place.secondRow.field}:${place.secondRow.rowId}`
    : ""

  const where =
    place.type === "rowCell"
      ? `rowCell:${place.field}:${place.rowId}:${place.column}${second}`
      : place.type === "gridCell"
        ? `gridCell:${place.field}:${place.itemId}:${place.rowId}:${place.column}${second}`
        : `table:${place.field}${second}`

  return `${kind}|${where}|${key}`
}

const single = z.union([z.string(), z.number(), z.boolean()])

const several = z.array(z.json())

const parts = z.record(z.string(), z.json())

// What a cell holds as one text, "" for an empty one. An answer of several parts, such as a
// pick of a grid, has them in the order of their names, as the database keeps them in one
// of its own.
function cellString<Value>(value: Value): string {
  if (value === undefined || value === null) {
    return ""
  }

  const one = single.safeParse(value)

  if (one.success) {
    return String(one.data).trim()
  }

  const list = several.safeParse(value)

  if (list.success) {
    return JSON.stringify(list.data.map(cellString))
  }

  return JSON.stringify(
    Object.entries(parts.parse(value))
      .toSorted(([one], [other]) => (one < other ? -1 : 1))
      .map(([key, held]) => [key, cellString(held)])
  )
}

// The place of a row in its table, by what its rows are known by: the ID, or for a table
// of fixed rows without one the first fixed value, such as a phase. -1 when it is not there.
export function rowIndexOf(
  tool: ToolDefinition,
  values: JsonObject,
  { field: key, rowId }: { field: string; rowId: string }
): number {
  const field = tool.fields.find((each) => each.key === key)

  if (field?.type !== "table") {
    return -1
  }

  const column = rowKeyColumn(field) ?? "id"
  const rows = tableOf(values, key)
  const at = rows.findIndex((row) => cellString(row[column]) === rowId)

  return at < 0
    ? (field.fixedRows ?? []).findIndex((row) => row[column] === rowId)
    : at
}

// What people typed in a row, by the keys of its columns.
function typedCellsOf(
  tool: ToolDefinition,
  values: JsonObject,
  at: { field: string; rowId: string }
): SuggestedCells {
  const field = tool.fields.find((each) => each.key === at.field)
  const row = tableOf(values, at.field)[rowIndexOf(tool, values, at)]

  return field?.type === "table" && row
    ? Object.fromEntries(
        field.columns
          .filter((column) => !column.systemFilled && !column.numbered)
          .map((column) => [column.key, cellString(row[column.key])])
      )
    : {}
}

// What the cells a warning is about hold. Once one of them holds something else, the
// AI's advice gives way to the app's own.
export function watchedCellsOf(
  { place, watchedCells }: Pick<ScreenWarning, "place" | "watchedCells">,
  values: JsonObject,
  tool: ToolDefinition
): SuggestedCells {
  if (watchedCells) {
    return Object.fromEntries(
      Object.entries(watchedCells).map(([key, held]) => [key, held.trim()])
    )
  }

  const second = place.secondRow
    ? Object.fromEntries(
        Object.entries(typedCellsOf(tool, values, place.secondRow)).map(
          ([key, held]) => [`second.${key}`, held]
        )
      )
    : {}

  if (place.type === "rowCell") {
    return { ...typedCellsOf(tool, values, place), ...second }
  }

  if (place.type === "gridCell") {
    const { cells, own } = itemGridOf(values[place.field])

    const held =
      place.itemId === ""
        ? own[place.rowId]?.[place.column]
        : cells[place.itemId]?.[place.rowId]?.[place.column]

    return { [place.column]: cellString(held), ...second }
  }

  return second
}

// Whether a place the AI named is on the screen as it is now.
export function isOnScreen(
  place: WarningPlace,
  tool: ToolDefinition,
  values: JsonObject
): boolean {
  const field = tool.fields.find((each) => each.key === place.field)

  if (place.secondRow && rowIndexOf(tool, values, place.secondRow) < 0) {
    return false
  }

  if (place.type === "rowCell") {
    return (
      field?.type === "table" &&
      field.columns.some(({ key }) => key === place.column) &&
      rowIndexOf(tool, values, place) >= 0
    )
  }

  if (place.type === "gridCell") {
    if (field?.type !== "itemGrid") {
      return false
    }

    const { items, rows } = gridSourcesOf(field, values)

    const columns =
      place.itemId === "" ? [...field.before, ...field.after] : field.cells

    return (
      (place.itemId === "" || items.some(({ id }) => id === place.itemId)) &&
      rows.some(({ id }) => id === place.rowId) &&
      columns.some(({ key }) => key === place.column)
    )
  }

  return field?.type === "table" || field?.type === "itemGrid"
}

export function sameCells(a: SuggestedCells, b: SuggestedCells): boolean {
  const keysA = Object.keys(a)
  const keysB = Object.keys(b)

  if (keysA.length !== keysB.length) {
    return false
  }

  return keysA.every((key) => a[key] === b[key])
}

// Where a warning or a note is, as its button says, such as "MSH-05, Fine Stress (MPa)" or
// "C1, criterion 3, Confidence".
export function placeLabel(
  place: WarningPlace,
  tool: ToolDefinition,
  values: JsonObject
): string {
  const field = tool.fields.find((each) => each.key === place.field)
  const { secondRow } = place
  const parts: string[] = []

  if (place.type === "table") {
    parts.push(field ? headingOf(field.label) : place.field)
  } else if (field?.type === "itemGrid" && place.type === "gridCell") {
    const at = gridSourcesOf(field, values).rows.findIndex(
      ({ id }) => id === place.rowId
    )

    const column = [...field.cells, ...field.before, ...field.after].find(
      ({ key }) => key === place.column
    )

    parts.push(
      place.itemId,
      // Only the rows of another table are known by an ID people see.
      "from" in field.rows || at < 0
        ? place.rowId
        : `${field.rowName.one} ${at + 1}`,
      column?.label ?? place.column
    )
  } else {
    const column =
      field?.type === "table"
        ? field.columns.find(({ key }) => key === place.column)
        : undefined

    parts.push(place.rowId, column?.label ?? place.column)
  }

  return [...parts, secondRow ? (secondRow.label ?? secondRow.rowId) : ""]
    .filter((part) => part !== "")
    .join(", ")
}

// Reconciles stored pending entries against what the app finds on the screen right now.
// Warnings always stand above notes, in the order of the rows.
export function reconcileScreenAi({
  rules,
  tool,
  values,
  around,
  stored,
}: {
  rules: ScreenAiRules
  tool: ToolDefinition
  values: JsonObject
  around: Around
  stored: readonly StoredScreenAiEntry[]
}): ShownScreenAiEntry[] {
  const kindById = new Map(rules.warningKinds.map((kind) => [kind.id, kind]))
  const liveWarnings = rules.warnings({ values, around })

  const storedWarningsByIdentity = new Map<
    string,
    Extract<StoredScreenAiEntry, { entryKind: "warning" }>
  >()

  const notes: ShownScreenNote[] = []

  for (const entry of stored) {
    if (entry.entryKind === "warning") {
      storedWarningsByIdentity.set(
        warningIdentity({
          kind: entry.kind,
          place: entry.place,
          key: entry.warningKey,
        }),
        entry
      )
    } else {
      notes.push({
        id: entry.id,
        entryKind: "note",
        kind: entry.kind,
        title: entry.title,
        place: entry.place,
        whereLabel: placeLabel(entry.place, tool, values),
        why: entry.why,
        quote: entry.quote,
      })
    }
  }

  const warnings: ShownScreenWarning[] = []

  for (const live of liveWarnings) {
    const idKey = warningIdentity(live)
    const found = storedWarningsByIdentity.get(idKey)

    // A new failing row appears at the next check, not before.
    if (!found) {
      continue
    }

    const kindDef = kindById.get(live.kind)

    if (!kindDef) {
      continue
    }

    const defaultAdvice = live.advice ?? kindDef.advice
    const watched = watchedCellsOf(live, values, tool)

    const keepsAiAdvice =
      !live.noAiAdvice &&
      found.advice !== null &&
      found.advice !== "" &&
      found.sentence === live.sentence &&
      sameCells(found.held, watched)

    warnings.push({
      id: found.id,
      entryKind: "warning",
      kind: live.kind,
      title: kindDef.name,
      key: live.key,
      place: live.place,
      whereLabel: placeLabel(live.place, tool, values),
      sentence: live.sentence,
      advice: keepsAiAdvice ? found.advice! : defaultAdvice,
      isAiAdvice: keepsAiAdvice,
    })
  }

  return [...warnings, ...notes]
}
