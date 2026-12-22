import { z } from "zod"

import type { JsonValue } from "@/db/schema"

const row = z.record(z.string(), z.json())

// The table's rows, leaving out anything that is not a row.
function rowsOf(table: JsonValue | undefined) {
  return z
    .array(z.unknown())
    .catch([])
    .parse(table ?? [])
    .flatMap((entry) => {
      const parsed = row.safeParse(entry)

      return parsed.success && !Array.isArray(entry) ? [parsed.data] : []
    })
}

// How many rows a table holds, such as D6.5's Total Revisions Logged.
export function rowCount(table: JsonValue | undefined): number {
  return rowsOf(table).length
}

// How many of a table's rows hold `value` in `column`, such as D6.5's Open
// Revisions, its rows still Pending.
export function rowsWith(
  table: JsonValue | undefined,
  column: string,
  value: string
): number {
  return rowsOf(table).filter((each) => each[column] === value).length
}
