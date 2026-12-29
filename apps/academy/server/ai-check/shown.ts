import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import type {
  Column,
  TableField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"

import type { AiSuggestion } from "@/db/schema"
import { textsHeld } from "@/lib/ai-check"
import { shownAiCheckOf, type ResolvedScreenAiCheck } from "@/lib/ai-checks"
import type {
  ShownAdditionMeta,
  ShownScreenSuggestion,
} from "@/lib/ai-suggestions-shown"
import { suggestionsOnRecord } from "@/server/ai/suggestions"
import { chapterRecord } from "@/server/thesis/draft/chapter-record"

import { readScreenAiAccess } from "./access"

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
  { rule, kinds }: ResolvedScreenAiCheck,
  row: AiSuggestion
): ShownScreenSuggestion {
  const { mode } = row
  const kind = row.kind ?? ""
  const table = tableFieldOf(tool, row.tableKey)

  // A new row is about no column. Anything else gives a value, or held one.
  const columnKey =
    row.rowId === null
      ? null
      : (Object.keys(mode === "note" ? row.held : row.cells)[0] ?? null)

  const column = columnOf(table, columnKey)

  const listPart =
    column?.type === "list"
      ? column.fields.find((part) => part.type !== "drawing")?.key
      : undefined

  let addition: ShownAdditionMeta | undefined

  if (mode === "addition") {
    const opened = rule.additions?.find((each) => each.kind === kind)

    if (opened?.to === "list" && column?.type === "list" && listPart) {
      addition = {
        to: "list",
        part: listPart,
        itemName: column.itemName,
        labels: column.labels ?? "letters",
      }
    } else if (opened?.to === "table" && table) {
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
        to: "table",
        firstColumn: opened.firstColumn,
        columns,
        ...(opened.parents && {
          parents: {
            table: opened.parents.table,
            nameColumn: opened.parents.nameColumn,
          },
        }),
      }
    }
  }

  const changeColumns =
    mode === "change" && table
      ? table.columns
          .filter((col) => row.cells[col.key] !== undefined)
          .map(({ key, label }) => ({ key, label }))
      : undefined

  return {
    id: row.id,
    mode,
    kind,
    kindLabel: kinds[kind]?.name ?? kind,
    tableKey: row.tableKey,
    tableLabel: table?.label ?? row.tableKey,
    rowId: row.rowId,
    columnKey,
    columnLabel: column?.label ?? columnKey,
    cells: row.cells,
    held: row.held,
    reason: row.reason ?? "",
    quote: row.quote,
    itemTexts:
      mode === "note" && listPart && columnKey
        ? textsHeld(row.held[columnKey])
        : [],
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
  const resolved = shownAiCheckOf(toolId)

  if (!tool || !resolved) {
    return []
  }

  const record = await chapterRecord(database, projectId, toolId)
  const all = record ? await suggestionsOnRecord(database, record.id) : []

  return all
    .filter(({ state }) => state === "pending")
    .map((row) => shownScreenSuggestion(tool, resolved, row))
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
