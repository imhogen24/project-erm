import type { JsonObject } from "@imhogen/engine/db/schema"
import type { TableField } from "@imhogen/engine/tools/define-tool"

// Whether somebody wrote something in a row: not what the app fills in, fixes or
// starts it with.
export const isRowStarted = (
  table: TableField,
  row: JsonObject,
  index?: number
): boolean =>
  table.columns.some(({ key, systemFilled, numbered, startsAs }) => {
    const held = row[key]

    return (
      !systemFilled &&
      !numbered &&
      (index === undefined || table.fixedRows?.[index]?.[key] === undefined) &&
      held !== undefined &&
      held !== null &&
      held !== "" &&
      String(held) !== startsAs
    )
  })
