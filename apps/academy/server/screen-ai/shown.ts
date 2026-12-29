import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import type {
  Column,
  TableField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"

import type { AiSuggestion } from "@/db/schema"
import type {
  ShownAdditionMeta,
  ShownScreenSuggestion,
} from "@/lib/screen-ai/suggestions"
import { suggestionsOnRecord } from "@/server/ai/suggestions"
import { chapterRecord } from "@/server/thesis/draft/chapter-record"

import { readScreenAiAccess } from "./access"
import { screenRulesOf } from "./registry"
import type { ScreenRules } from "./rules"

function tableFieldOf(
  tool: ToolDefinition,
  tableKey: string
): TableField | undefined {
  const field = tool.fields.find((each) => each.key === tableKey)

  return field?.type === "table" ? field : undefined
}

function columnOf(
  table: TableField | undefined,
  columnKey: string | null
): Column | undefined {
  if (!table || !columnKey) {
    return undefined
  }

  return table.columns.find((each) => each.key === columnKey)
}

export function shownScreenSuggestion(
  tool: ToolDefinition,
  rules: ScreenRules,
  row: AiSuggestion
): ShownScreenSuggestion {
  const sort = row.sort!
  const kind = row.kind!
  const table = tableFieldOf(tool, row.tableKey)
  const column = columnOf(table, row.columnKey)
  const kindSpec = rules.kinds[kind]

  let addition: ShownAdditionMeta | undefined

  if (sort === "addition") {
    const target = rules.additions.find((each) =>
      each.target === "list"
        ? each.table === row.tableKey && each.column === row.columnKey
        : each.table === row.tableKey && row.rowId === null
    )

    if (target?.target === "list" && column?.type === "list") {
      addition = {
        target: "list",
        part: target.part,
        itemName: column.itemName,
        labels: column.labels ?? "letters",
      }
    } else if (target?.target === "table" && table) {
      // Show every cell the suggestion fills plus any required non-system column
      // (such as Unit and Target, which stay empty and display "Not given").
      const columns = table.columns
        .filter(
          (col) =>
            col.key !== "id" &&
            !col.systemFilled &&
            (row.cells[col.key] !== undefined || Boolean(col.required))
        )
        .map(({ key, label, required }) => ({
          key,
          label,
          required: Boolean(required),
        }))

      addition = {
        target: "table",
        firstColumn: target.firstColumn,
        columns,
        ...(target.trackParents && {
          trackParents: {
            parentTable: target.trackParents.parentTable,
            parentNameColumn: target.trackParents.parentNameColumn,
          },
        }),
      }
    }
  }

  const changeColumns =
    sort === "change" && table
      ? table.columns
          .filter((col) => row.cells[col.key] !== undefined)
          .map(({ key, label }) => ({ key, label }))
      : undefined

  const listPart =
    column?.type === "list"
      ? (column.fields.find((part) => part.type !== "drawing")?.key ??
        "solution")
      : undefined

  return {
    id: row.id,
    sort,
    kind,
    kindLabel: kindSpec?.label ?? kind,
    tableKey: row.tableKey,
    tableLabel: table?.label ?? row.tableKey,
    rowId: row.rowId,
    columnKey: row.columnKey,
    columnLabel: column?.label ?? row.columnKey,
    cells: row.cells,
    held: row.held,
    why: row.why ?? kindSpec?.fallbackWhy ?? "",
    quote: row.quote,
    optionTexts: row.optionTexts ?? null,
    ...(column?.type === "list" && {
      listPart,
      listLabels: column.labels ?? "letters",
      listItemName: column.itemName,
    }),
    ...(addition && { addition }),
    ...(changeColumns && { changeColumns }),
  }
}

export async function pendingShownSuggestions(
  database: Reader,
  { projectId, toolId }: { projectId: string; toolId: string }
): Promise<ShownScreenSuggestion[]> {
  const tool = getTool(toolId)
  const rules = screenRulesOf(toolId)

  if (!tool || !rules) {
    return []
  }

  const record = await chapterRecord(database, projectId, toolId)
  const all = record ? await suggestionsOnRecord(database, record.id) : []

  return all
    .filter(({ state }) => state === "pending")
    .map((row) => shownScreenSuggestion(tool, rules, row))
}

export async function readWaitingScreenSuggestions({
  ctx,
  input: { projectId, toolId },
}: {
  ctx: ActionContext
  input: { projectId: string; toolId: string }
}): Promise<ShownScreenSuggestion[]> {
  const access = await readScreenAiAccess(ctx, { projectId, toolId })

  if (!access.maySee) {
    return []
  }

  return pendingShownSuggestions(ctx.database, { projectId, toolId })
}
