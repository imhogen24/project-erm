import type { JsonObject } from "@imhogen/engine/db/schema"

import { textOf } from "@/lib/cell-values"
import { tableOf } from "@/lib/gate"
import { OWN, ownCells } from "@/workbooks/02C/equations"

// The equation of each calculation, in the order of the table: its name in the library, or
// what the team wrote for one of its own. For a later phase, which may not read the
// workbook of the calculations itself.
export const equationNamesOf = (
  payload: JsonObject | undefined
): (string | undefined)[] =>
  tableOf(payload, "calculations").map((row) => {
    const name = textOf(row.equation)

    return name === OWN ? textOf(row[ownCells.equation]) : name
  })
