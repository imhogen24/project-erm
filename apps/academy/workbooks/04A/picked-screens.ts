import { ownRowOptions } from "@imhogen/engine/fields/own-rows"
import type { TableField } from "@imhogen/engine/tools/define-tool"

import type { GateWork } from "@/lib/gate"

// A row described as "N/A" is not offered, as in the list itself (describedRows in
// packages/engine/src/records/options-from.ts).
const isOffered = (option: string) => !/: n\/a$/i.test(option)

// The table with the rows of the other screens its lists pick from, as `records`
// holds those screens, so a pick of a row that is gone counts as no answer.
export const withPickedScreens = (
  table: TableField,
  records: GateWork["records"]
): TableField => ({
  ...table,
  columns: table.columns.map((column) => {
    if (column.type !== "select" || !Array.isArray(column.optionsFrom)) {
      return column
    }

    const options = column.optionsFrom.flatMap(({ tool, ...source }) =>
      tool === undefined
        ? []
        : ownRowOptions([source], records[tool] ?? {}).filter(isOffered)
    )

    return { ...column, options: [...column.options, ...options] }
  }),
})
