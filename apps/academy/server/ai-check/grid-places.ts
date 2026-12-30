import {
  itemRowKey,
  linkedCellKey,
  secondRowKey,
  type LinkedCell,
  type SentGrid,
  type SentGridRow,
  type SentScreenData,
} from "@/lib/ai-check"
import type { SuggestedCells } from "@/db/ai-lists"

import type { InternalContext, Placed } from "./checks"
import type { ScreenAiSuggested } from "./schema"

// Where a note in an item grid is, and the further cells any note rests on: those a rule
// names in `restsOn`, and a second row in another table or grid. Knows no workbook.

const sameName = (one: string, other: string) =>
  one.trim().toLowerCase() === other.trim().toLowerCase()

// The AI knows a row by its name, such as "criterion 3".
const rowNamed = (grid: SentGrid | undefined, name: string) =>
  grid?.rows.find((row) => sameName(row.name, name))

const hasGridRow = (grid: SentGrid | undefined, key: string) =>
  grid?.rows.some((row) => row.key === key) ?? false

const cellIn = (row: SentGridRow, itemId: string, key: string) =>
  row.cells[itemId]?.[key] ?? row.own[key] ?? ""

type Second = {
  rowId: string
  // Its table or grid, when that is another one.
  tableKey?: string
  valueOf: (key: string) => string
}

// The second row a suggestion names, "wrong" for one that is not there, or the row itself.
function secondOf(
  raw: ScreenAiSuggested,
  { rowId, itemId }: { rowId: string; itemId: string },
  { material, now }: InternalContext
): Second | "wrong" | undefined {
  if (raw.secondRow === null) {
    return undefined
  }

  const name = raw.secondRow.trim()
  const tableKey = raw.secondTable?.trim() || (raw.table ?? "")
  const elsewhere = tableKey === raw.table ? {} : { tableKey }
  const read: SentScreenData = material.sent.screen
  const present: SentScreenData = now.sent.screen
  const grid = read.grids?.[tableKey]

  if (grid) {
    const row = rowNamed(grid, name)

    return row &&
      hasGridRow(present.grids?.[tableKey], row.key) &&
      (tableKey !== raw.table || row.key !== rowId)
      ? {
          ...elsewhere,
          rowId: row.key,
          valueOf: (key) => cellIn(row, itemId, key),
        }
      : "wrong"
  }

  const row = read.tables[tableKey]?.find(({ key }) => key === name)

  return row &&
    present.tables[tableKey]?.some(({ key }) => key === name) &&
    (tableKey !== raw.table || name !== rowId)
    ? { ...elsewhere, rowId: name, valueOf: (key) => row.cells[key] ?? "" }
    : "wrong"
}

const heldOf = (
  keys: readonly string[],
  named: (key: string) => string,
  valueOf: (key: string) => string
): SuggestedCells =>
  Object.fromEntries(keys.map((key) => [named(key), valueOf(key)]))

const asItIs = (key: string) => key

// A suggestion in a grid is always a note at one cell. Any value it gives is left out.
export function placedInGrid(
  raw: ScreenAiSuggested,
  context: InternalContext
): Placed | undefined {
  const { rule, material, now } = context
  const tableKey = raw.table ?? ""
  const gridRule = rule.grids?.[tableKey]
  const read = material.sent.screen.grids?.[tableKey]
  const present = now.sent.screen.grids?.[tableKey]
  const row = rowNamed(read, raw.row ?? "")
  const itemId = raw.item?.trim() ?? ""
  const [cell] = raw.cells

  if (
    !gridRule ||
    !read ||
    !present ||
    !row ||
    !hasGridRow(present, row.key) ||
    !cell ||
    raw.cells.length !== 1
  ) {
    return undefined
  }

  const column = cell.cell
  const sent = itemId === "" ? row.own : row.cells[itemId]

  // `sent` has only the cells the rule names, and only of the items that were there.
  if (
    sent?.[column] === undefined ||
    (itemId !== "" && !present.items.includes(itemId))
  ) {
    return undefined
  }

  const second = secondOf(raw, { rowId: row.key, itemId }, context)

  if (second === "wrong") {
    return undefined
  }

  const rests = rule.restsOn?.[raw.kind]

  const itemRow =
    read.itemsTable === undefined
      ? undefined
      : material.sent.screen.tables[read.itemsTable]?.find(
          ({ key }) => key === itemId
        )

  return {
    mode: "note",
    tableKey,
    rowId: row.key,
    itemId,
    cellKey: column,
    secondRowId: second?.rowId ?? null,
    ...(second?.tableKey !== undefined && { secondTableKey: second.tableKey }),
    cells: {},
    held: {
      [column]: sent[column],
      ...heldOf(rests?.row ?? [], asItIs, (key) => cellIn(row, itemId, key)),
      ...(second &&
        heldOf(
          rests?.second ?? (second.tableKey === undefined ? [column] : []),
          secondRowKey,
          second.valueOf
        )),
      ...(itemRow &&
        heldOf(
          rests?.item ?? [],
          itemRowKey,
          (key) => itemRow.cells[key] ?? ""
        )),
    },
  }
}

// What the row that a cell of this one picks on another screen had when it was read.
const heldElsewhere = (
  linked: readonly LinkedCell[],
  row: { cells: Readonly<Record<string, string>> } | undefined,
  { material }: InternalContext
): SuggestedCells =>
  Object.fromEntries(
    linked.flatMap((to) => {
      const picked = material.sent.otherScreens[to.toolId]?.tables[
        to.table
      ]?.find(({ key }) => key === row?.cells[to.cell])

      return picked ? [[linkedCellKey(to), picked.cells[to.column] ?? ""]] : []
    })
  )

// The same for a note or a change at a cell of a table: what it rests on beside its own cell.
export function withFurtherCells(
  placed: Placed,
  raw: ScreenAiSuggested,
  context: InternalContext
): Placed | undefined {
  const { tableKey, rowId, mode } = placed
  const rests = context.rule.restsOn?.[raw.kind]
  const further = rests?.row ?? []
  const linked = rests?.linked ?? []
  const isElsewhere = (raw.secondTable?.trim() || tableKey) !== tableKey

  if (rowId === null) {
    return placed
  }

  // A second row in the same table was looked at with the cells, and rests on the same
  // ones unless the rule names others.
  const second =
    raw.secondRow !== null && (isElsewhere || rests?.second)
      ? secondOf(raw, { rowId, itemId: "" }, context)
      : undefined

  if (second === "wrong") {
    return undefined
  }

  const row = context.readTables.get(tableKey)?.get(rowId)

  // A change that rests on further cells can no longer be accepted once one of them changed.
  if (mode === "change") {
    return {
      ...placed,
      held: {
        ...placed.held,
        ...heldOf(further, asItIs, (key) => row?.cells[key] ?? ""),
      },
    }
  }

  if (
    mode !== "note" ||
    (further.length === 0 && linked.length === 0 && !second)
  ) {
    return placed
  }

  const named = raw.cells.map(({ cell }) => cell)

  const ownHeld = Object.fromEntries(
    Object.entries(placed.held).filter(([key]) => named.includes(key))
  )

  return {
    ...placed,
    cellKey: named.find((cell) => !further.includes(cell)) ?? named[0],
    ...(second?.tableKey !== undefined && {
      secondRowId: second.rowId,
      secondTableKey: second.tableKey,
    }),
    held: {
      ...(second ? ownHeld : placed.held),
      ...heldOf(further, asItIs, (key) => row?.cells[key] ?? ""),
      ...heldElsewhere(linked, row, context),
      ...(second && heldOf(rests?.second ?? [], secondRowKey, second.valueOf)),
    },
  }
}
