import type { JsonObject } from "@imhogen/engine/db/schema"
import { rowKeyColumn } from "@imhogen/engine/fields/comment-rows"
import { itemGridOf } from "@imhogen/engine/fields/item-grid"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { headingOf } from "@imhogen/ui/lib/headings"
import { z } from "zod"

import type { SuggestedCells, WarningPlace } from "@/db/ai-lists"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"

import type {
  CheckKind,
  ScreenWarning,
  ShownScreenAiEntry,
  ShownScreenNote,
  ShownScreenProposal,
  ShownScreenWarning,
  StoredScreenAiEntry,
} from "./ai-check"
import type { ResolvedScreenAiCheck } from "./ai-checks"
import {
  gridPlaceNames,
  isPlacedNoteActive,
  secondRowName,
} from "./ai-note-places"
import { isNoteActive, shownItems, shownProposal } from "./ai-suggestions-shown"

// Which warning is which, where it is, and what the box shows for the answers as they are
// typed. Pure functions the server and the browser share.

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
    parts.push(...gridPlaceNames(field, place, values))
  } else {
    const column =
      field?.type === "table"
        ? field.columns.find(({ key }) => key === place.column)
        : undefined

    parts.push(place.rowId, column?.label ?? place.column)
  }

  return [...parts, secondRow ? secondRowName(secondRow, tool, values) : ""]
    .filter((part) => part !== "")
    .join(", ")
}

// Reconciles stored pending entries against what the app finds on the screen right now.
// Warnings always stand above the rest, in the order of the rows.
export function reconcileScreenAi({
  resolved: { rule, kinds },
  tool,
  values,
  around,
  stored,
}: {
  resolved: ResolvedScreenAiCheck
  tool: ToolDefinition
  values: JsonObject
  around: Around
  stored: readonly StoredScreenAiEntry[]
}): ShownScreenAiEntry[] {
  // A live warning that no check stored is never shown, and the rules may take long: this
  // runs with every key somebody types.
  const liveWarnings = stored.some(({ entryKind }) => entryKind === "warning")
    ? (rule.warnings?.find({ values, around }) ?? [])
    : []

  const storedWarningsByIdentity = new Map<
    string,
    Extract<StoredScreenAiEntry, { entryKind: "warning" }>
  >()

  const others: (ShownScreenNote | ShownScreenProposal)[] = []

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

      continue
    }

    const { id, title, place, why, quote } = entry
    const whereLabel = placeLabel(place, tool, values)
    const shared = { id, title, place, whereLabel, why, quote }

    if (entry.entryKind === "proposal") {
      others.push({
        ...shared,
        entryKind: "proposal",
        ...shownProposal(entry.proposal, values),
      })

      continue
    }

    const { secondRow: second } = place

    // In a grid, or with its second row in another table.
    if (place.type === "gridCell" || (second && second.field !== place.field)) {
      if (isPlacedNoteActive(entry, tool, values)) {
        others.push({ ...shared, entryKind: "note" })
      }

      continue
    }

    const rowAt = (at: { field: string; rowId: string }) =>
      tableOf(values, at.field)[rowIndexOf(tool, values, at)]

    // A note that is in no row may be on a field of the screen itself.
    const row = place.type === "rowCell" ? rowAt(place) : values
    const secondRow = second && rowAt(second)

    if (isNoteActive(entry, row, secondRow, around.records)) {
      others.push({ ...shared, entryKind: "note", ...shownItems(entry, row) })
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

    const kind: CheckKind | undefined = kinds[live.kind]

    if (!kind) {
      continue
    }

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
      title: kind.name,
      key: live.key,
      place: live.place,
      whereLabel: placeLabel(live.place, tool, values),
      sentence: live.sentence,
      advice: keepsAiAdvice ? found.advice! : (live.advice ?? kind.fallback),
      isAiAdvice: keepsAiAdvice,
    })
  }

  return [...warnings, ...others]
}
