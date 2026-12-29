import type {
  Column,
  Field,
  TableField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"

import type { AiSuggestion } from "@/db/schema"
import {
  textsHeld,
  type AdditionPlace,
  type NotedItems,
  type ScreenAiCheck,
  type ScreenProposal,
} from "@/lib/ai-check"

// What the box and the server need to know of a stored suggestion with new values, and of
// a note about items of a list.

type Stored = Pick<
  AiSuggestion,
  "mode" | "kind" | "tableKey" | "rowId" | "secondRowId" | "cells" | "held"
>

function tableFieldOf(
  tool: ToolDefinition | undefined,
  tableKey: string
): TableField | undefined {
  const field = tool?.fields.find((each) => each.key === tableKey)

  return field?.type === "table" ? field : undefined
}

// A new row is about no column. Anything else gives a value, or held one.
export const columnKeyOf = ({
  mode,
  rowId,
  cells,
  held,
}: Stored): string | null =>
  mode === "addition" && rowId === null
    ? null
    : (Object.keys(mode === "note" ? held : cells)[0] ?? null)

const textPartIn = (column: Column | undefined): string | undefined =>
  column?.type === "list"
    ? column.fields.find((part) => part.type !== "drawing")?.key
    : undefined

export function notedItemsOf(
  tool: ToolDefinition | undefined,
  row: Stored
): NotedItems | undefined {
  const key = columnKeyOf(row)

  const column = tableFieldOf(tool, row.tableKey)?.columns.find(
    (each) => each.key === key
  )

  const part = textPartIn(column)
  const texts = key === null ? [] : textsHeld(row.held[key])

  return column?.type === "list" && part && texts.length > 0
    ? { texts, part, itemName: column.itemName, labels: column.labels }
    : undefined
}

function additionPlaceOf(
  { additions = [] }: ScreenAiCheck,
  { mode, kind }: Stored,
  column: Column | undefined
): AdditionPlace | undefined {
  const opened =
    mode === "addition"
      ? additions.find((each) => each.kind === kind)
      : undefined

  if (opened?.to === "table") {
    const { firstColumn, parents } = opened

    return { to: "table", firstColumn, parents }
  }

  const part = textPartIn(column)

  return opened && column?.type === "list" && part
    ? { to: "list", part, itemName: column.itemName, labels: column.labels }
    : undefined
}

export function proposalOf(
  tool: ToolDefinition | undefined,
  rule: ScreenAiCheck,
  row: Stored
): ScreenProposal {
  const { mode, tableKey, rowId, secondRowId, cells, held } = row

  const inTable = tableFieldOf(tool, tableKey)?.columns ?? []

  // Without a table, the fields of the screen itself.
  const columns: readonly (Field | Column)[] =
    tableKey === "" ? (tool?.fields ?? []) : inTable

  const columnKey = columnKeyOf(row)

  return {
    mode,
    tableKey,
    rowId,
    ...(secondRowId !== null && { secondRowId }),
    columnKey,
    cells,
    held,
    addition: additionPlaceOf(
      rule,
      row,
      inTable.find(({ key }) => key === columnKey)
    ),
    // A new row also shows what it needs and does not get, such as a unit.
    columns: columns.flatMap((column) =>
      cells[column.key] !== undefined ||
      (mode === "addition" &&
        column.key !== "id" &&
        !column.systemFilled &&
        Boolean(column.required))
        ? [{ key: column.key, label: column.label }]
        : []
    ),
  }
}
