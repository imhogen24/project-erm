import type { JsonObject } from "@imhogen/engine/db/schema"
import { itemGridOf } from "@imhogen/engine/fields/item-grid"

import { tableOf } from "@/lib/gate"
import { isRowStarted } from "@/lib/started-rows"
import { factors, measures, runs } from "@/workbooks/04F/doe-tables"
import { log, MEASURED, REACHED } from "@/workbooks/04F/run-log-table"

// The tables of P6.1 whose rows can have an answer on P6.3.
export const RUNS = runs.field.key

export const ITEMS_WITH_DATA = [factors.field.key, measures.field.key]

// The runs and the factors or measures that have an answer on P6.3.
export function rowsWithData(data: JsonObject | undefined) {
  const grids = [REACHED, MEASURED].map((key) => itemGridOf(data?.[key]).cells)

  const answered = grids.flatMap((cells) =>
    Object.entries(cells).flatMap(([item, byRun]) =>
      Object.entries(byRun).flatMap(([run, held]) =>
        Object.keys(held).length > 0 ? [{ item, run }] : []
      )
    )
  )

  return {
    runs: new Set([
      ...answered.map(({ run }) => run),
      ...tableOf(data, log.key).flatMap((row) =>
        isRowStarted(log, row) ? [String(row.id)] : []
      ),
    ]),
    items: new Set(answered.map(({ item }) => item)),
  }
}

// The same of the two grids alone, without the log.
export const gridsWithData = (data: JsonObject) =>
  rowsWithData({
    [REACHED]: data[REACHED] ?? null,
    [MEASURED]: data[MEASURED] ?? null,
  })
