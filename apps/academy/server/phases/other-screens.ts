import type { Database } from "@/db"
import {
  liveColumnOptionsOf,
  type SourceReader,
} from "@imhogen/engine/records/options-from"
import { withGridSources } from "@imhogen/engine/records/item-grids"
import { toolAsShown } from "@imhogen/engine/records/shown-fields"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import type { PhaseAnswers } from "./changed-fields"

type Reader = Pick<Database, "select">

// The screen as its page shows it, with the rows of other screens its pick lists
// offer, as they are saved now. With `kept`, as they were in that version of the
// phase, so a picked requirement has the words of then. A list of another table of
// the same screen is filled in by the page as it is typed.
export async function withOtherScreens(
  database: Reader,
  projectId: string,
  tool: ToolDefinition,
  kept?: PhaseAnswers
): Promise<ToolDefinition> {
  const shown = toolAsShown(tool, { client: false })

  // Never a record of today: a screen that version does not have offers nothing.
  const read: SourceReader | undefined =
    kept && (async (toolId) => kept.get(toolId) ?? {})

  const live = await liveColumnOptionsOf(database, projectId, tool.id, {}, read)

  // What a grid follows of the other screens, such as the concepts.
  const fields = await withGridSources(database, projectId, shown.fields, read)

  return {
    ...shown,
    fields: fields.map((field) =>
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
