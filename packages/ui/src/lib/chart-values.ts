import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { keptColumnsOf, shownIds } from "@imhogen/engine/fields/kept-ids"
import type { FieldValue, FormValues } from "@imhogen/engine/fields/values"
import { withLive } from "@imhogen/engine/fields/with-live"
import type { Field } from "@imhogen/engine/tools/define-tool"
import type { RawValue } from "@imhogen/ui/components/field-control"
import { z } from "zod"

const rowsIn = z.array(z.record(z.string(), z.json())).catch([])

const isEmpty = (value: JsonValue | undefined) =>
  value === undefined || value === null || value === ""

// The answers as a chart reads them while people type: the PDF has the same ones
// (apps/academy/server/phases/shown-screen.ts). `typed` leaves out the cells the app
// fills in, so those come from the rows as the form holds them and from what the app
// works out now, and a row not saved yet has the ID its save will give it.
export function chartValues(
  fields: readonly Field[],
  {
    saved,
    typed,
    held,
    live,
    lastNumber,
  }: {
    saved: FormValues
    typed: FormValues
    held: Readonly<Record<string, FieldValue | RawValue>>
    live: JsonObject
    // The highest number given so far in a table that keeps its IDs.
    lastNumber: (table: string) => number
  }
): JsonObject {
  // SAFETY: what a form holds is JSON.
  const answers = { ...saved, ...typed } as JsonObject

  // One the app works out and that is empty now is not the one that was saved.
  for (const [key, value] of Object.entries(live)) {
    if (isEmpty(value)) {
      answers[key] = null
    }
  }

  for (const field of fields) {
    if (field.type !== "table" || (field.systemFilled && field.readOnly)) {
      continue
    }

    const inForm = rowsIn.parse(held[field.key])

    const byApp = field.columns.filter(
      (column) => column.systemFilled || column.inherited
    )

    answers[field.key] = rowsIn
      .parse(answers[field.key])
      .map((row, index): JsonObject => ({
        ...Object.fromEntries(
          byApp.flatMap(({ key }) => {
            const cell = inForm[index]?.[key]

            return isEmpty(cell) ? [] : [[key, cell!]]
          })
        ),
        ...row,
      }))
  }

  const worked = withLive(answers, live)

  // Last, as the rows the app works out still hold what stands in for a new ID.
  for (const kept of keptColumnsOf(fields)) {
    const rows = rowsIn.parse(worked[kept.table])
    const ids = shownIds(kept, rows, lastNumber(kept.table))

    worked[kept.table] = rows.map((row, index): JsonObject => ({
      ...row,
      [kept.column]: ids[index]!,
    }))
  }

  return worked
}
