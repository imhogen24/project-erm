import type { Database } from "@/db"
import {
  liveColumnOptionsOf,
  type SourceReader,
} from "@imhogen/engine/records/options-from"
import { pickedFrom } from "@imhogen/engine/records/project-reads"
import { toolAsShown } from "@imhogen/engine/records/shown-fields"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"

import type { PhaseAnswers } from "./changed-fields"

type Reader = Pick<Database, "select">

// The screen as its page shows it, with the rows of other screens its pick lists
// offer, as they are saved now. With `kept`, as they were in that version of the
// phase, so a picked requirement has the words of then. A list of another table of
// the same screen is filled in by the page as it is typed.
export async function screenWithLists(
  database: Reader,
  projectId: string,
  tool: ToolDefinition,
  kept?: PhaseAnswers
): Promise<ToolDefinition> {
  const shown = toolAsShown(tool, { client: false })

  const read: SourceReader | undefined =
    kept &&
    (async (toolId) =>
      kept.get(toolId) ??
      // A screen of the same phase that has no copy had nothing in that version.
      // Another phase has versions of its own.
      (getTool(toolId)?.workbook === tool.workbook
        ? {}
        : pickedFrom(database, projectId, toolId)))

  const live = await liveColumnOptionsOf(database, projectId, tool.id, {}, read)

  if (live.size === 0) {
    return shown
  }

  return {
    ...shown,
    fields: shown.fields.map((field) =>
      field.type === "table"
        ? {
            ...field,
            columns: field.columns.map((column) => {
              const options = live.get(field.key)?.get(column.key)

              return column.type === "select" && options
                ? { ...column, options }
                : column
            }),
          }
        : field
    ),
  }
}
