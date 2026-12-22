import { z } from "zod"

import type { JsonValue } from "@/db/schema"
import type { CellValue } from "@/lib/tool-definition"

// One row's signature, such as a technician's on D8.3: the table, the row's
// place in it, from 0, and the signature column.
export type RowSignature = { field: string; row: number; column: string }

const object = z.record(z.string(), z.json())

// A row as the database holds it, or as the form sends it.
type Row = Readonly<Record<string, JsonValue | CellValue | undefined>>

// A value as one text, each object's keys in order, so a row reads the same
// whether it came from the form or back from the database, which keeps an
// object's keys in an order of its own.
function canonical(value: Row): string {
  return JSON.stringify(value, (_key: string, held: JsonValue) => {
    const parsed = Array.isArray(held) ? undefined : object.safeParse(held).data

    return parsed
      ? Object.fromEntries(
          Object.entries(parsed).sort(([a], [b]) => a.localeCompare(b))
        )
      : held
  })
}

// Whether two rows hold the same cells, leaving out the `leaving` columns,
// such as the row's signatures, and cells with no value, which the database
// never holds: a sign-off stays, and shows, only on a row that is as it was
// when signed, such as D8.1's finished task.
export function sameRow(a: Row, b: Row, leaving: readonly string[]): boolean {
  const kept = (row: Row) =>
    Object.fromEntries(
      Object.entries(row).filter(
        ([key, value]) => value !== undefined && !leaving.includes(key)
      )
    )

  return canonical(kept(a)) === canonical(kept(b))
}
