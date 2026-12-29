import { joinPicks, picksOf } from "@imhogen/engine/fields/multi-pick"

import type { SuggestedCells } from "@/db/ai-lists"
import {
  heldTexts,
  type AdditionRule,
  type ListAddition,
  type SentRow,
  type TableAddition,
} from "@/lib/ai-check"
import { sameWords } from "@/lib/ai-suggestions-shown"
import { isBackedBy } from "@/server/ai/approved-work/tokens"

import {
  LONGEST_VALUE,
  withoutRowIds,
  type InternalContext,
  type Placed,
} from "./checks"
import type { ScreenAiSuggested } from "./schema"

// What checks.ts asks of a suggestion that adds something, and of a note about items of a
// list. Knows no workbook: a screen's rule says where something may be added.

// A number or an ID that is nowhere in the students' text. The IDs of rows that were sent
// are no numbers.
const inventsNumber = (
  text: string,
  { material, studentTokens }: InternalContext
) => !isBackedBy(withoutRowIds(text, material.sentRowIds), studentTokens)

const additionsBefore = (
  { before }: InternalContext,
  table: string,
  row: string | null
) =>
  before.filter(
    ({ mode, tableKey, rowId }) =>
      mode === "addition" && tableKey === table && rowId === row
  )

function listAdditionOf(
  raw: ScreenAiSuggested,
  { table, column, tracked, fullAt }: ListAddition,
  context: InternalContext
): Placed | undefined {
  const rowId = raw.row?.trim() ?? ""
  const readRow = context.readTables.get(table)?.get(rowId)
  const nowRow = context.nowTables.get(table)?.get(rowId)

  const text =
    raw.cells.find(({ cell }) => cell === column)?.value?.trim() ?? ""

  if (
    !readRow ||
    !nowRow ||
    text === "" ||
    text.length > LONGEST_VALUE ||
    inventsNumber(text, context)
  ) {
    return undefined
  }

  const items = nowRow.items?.[column] ?? []

  const others = additionsBefore(context, table, rowId).filter(
    ({ cells }) => cells?.[column] !== undefined
  )

  const waiting = others.filter(({ state }) => state === "pending").length

  if (
    (fullAt !== undefined && items.length + waiting >= fullAt) ||
    items.some((item) => sameWords(item, text)) ||
    others.some(({ cells }) => sameWords(cells?.[column] ?? "", text))
  ) {
    return undefined
  }

  return {
    mode: "addition",
    tableKey: table,
    rowId,
    secondRowId: null,
    cells: { [column]: text },
    held: Object.fromEntries(
      tracked.map((key) => [key, readRow.cells[key] ?? ""])
    ),
  }
}

function tableAdditionOf(
  raw: ScreenAiSuggested,
  { table, columns, firstColumn, parents, most, kind }: TableAddition,
  context: InternalContext
): Placed | undefined {
  const cells: SuggestedCells = Object.fromEntries(
    raw.cells.flatMap(({ cell, value }) => {
      const text = value?.trim() ?? ""

      return columns.includes(cell) && text !== "" ? [[cell, text]] : []
    })
  )

  const first = cells[firstColumn] ?? ""

  const typed = Object.entries(cells).flatMap(([key, value]) =>
    key === parents?.column ? [] : [value]
  )

  if (
    first === "" ||
    typed.some((text) => text.length > LONGEST_VALUE) ||
    inventsNumber(typed.join("\n"), context)
  ) {
    return undefined
  }

  const others = additionsBefore(context, table, null)

  const rows = [...(context.nowTables.get(table)?.values() ?? [])]

  if (
    rows.some((row) => sameWords(row.cells[firstColumn] ?? "", first)) ||
    others.some((other) => sameWords(other.cells?.[firstColumn] ?? "", first))
  ) {
    return undefined
  }

  if (
    most !== undefined &&
    context.kept.filter((each) => each.kind === kind).length >= most
  ) {
    return undefined
  }

  const placed = {
    mode: "addition" as const,
    tableKey: table,
    rowId: null,
    secondRowId: null,
  }

  if (!parents) {
    return { ...placed, cells, held: {} }
  }

  const picked = [...new Set(picksOf(cells[parents.column] ?? ""))]

  const read = picked.flatMap((id) => {
    const row = context.readTables.get(parents.table)?.get(id)

    return row && context.nowTables.get(parents.table)?.has(id) ? [row] : []
  })

  // A made-up parent, or none.
  if (read.length === 0 || read.length !== picked.length) {
    return undefined
  }

  return {
    ...placed,
    cells: { ...cells, [parents.column]: joinPicks(picked) },
    held: Object.fromEntries(
      read.map((row) => [row.key, row.cells[parents.nameColumn] ?? ""])
    ),
  }
}

// An addition where the screen's rule opens one. One with a made-up number is left out: a
// note about something that is not there would say nothing.
export const additionOf = (
  raw: ScreenAiSuggested,
  rule: AdditionRule,
  context: InternalContext
): Placed | undefined => {
  if (raw.table !== rule.table) {
    return undefined
  }

  if (rule.to === "list") {
    return listAdditionOf(raw, rule, context)
  }

  return raw.row === null ? tableAdditionOf(raw, rule, context) : undefined
}

const itemThatSays = (items: readonly string[], text: string) =>
  items.find((item) => item === text.trim()) ??
  items.find((item) => sameWords(item, text))

// A note about items of a list, which are known by their text since their letters move.
// Undefined for any other suggestion, and for one that names an item that is not there.
export function notedItemsOf(
  raw: ScreenAiSuggested,
  { readTables, nowTables }: InternalContext
): Placed | undefined {
  const column = raw.cells[0]?.cell ?? ""
  const rowId = raw.row?.trim() ?? ""

  const itemsIn = (tables: ReadonlyMap<string, ReadonlyMap<string, SentRow>>) =>
    tables.get(raw.table ?? "")?.get(rowId)?.items?.[column]

  const read = itemsIn(readTables)
  const now = itemsIn(nowTables)

  if (
    raw.table === null ||
    raw.mode !== "note" ||
    raw.secondRow !== null ||
    !read ||
    !now ||
    raw.cells.some(({ cell }) => cell !== column)
  ) {
    return undefined
  }

  const named = raw.cells.flatMap(({ value }) => (value?.trim() ? [value] : []))

  // One that names none is about the item it quotes.
  const found = (named.length > 0 ? named : [raw.quote]).map((text) =>
    itemThatSays(read, text)
  )

  const texts = found.flatMap((text) =>
    text !== undefined && now.includes(text) ? [text] : []
  )

  if (texts.length !== found.length || new Set(texts).size !== texts.length) {
    return undefined
  }

  return {
    mode: "note",
    tableKey: raw.table,
    rowId,
    secondRowId: null,
    cells: {},
    // Always in one order, so the same note is known again.
    held: { [column]: heldTexts(texts.toSorted()) },
  }
}
