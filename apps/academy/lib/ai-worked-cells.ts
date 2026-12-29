import type { JsonObject } from "@imhogen/engine/db/schema"
import { isWaiting } from "@imhogen/engine/fields/kept-ids"
import { z } from "zod"

import type { AlsoSent } from "@/lib/ai-check"
import { tableOf } from "@/lib/gate"

type SentTable = NonNullable<AlsoSent["results"]>[number]

type WorkedTable = {
  key: string
  label: string
  columns: readonly { key: string; label: string; systemFilled?: boolean }[]
}

const cell = z.union([z.string(), z.number().transform(String)]).catch("")

// The cells the app fills in, as an AI check sends them beside the answers. `worked` is what
// the screen's own values function gives (lib/live-values.ts), so they read as on the screen.
export function workedCellsOf(
  { key, label, columns }: WorkedTable,
  values: JsonObject,
  worked: JsonObject
): SentTable {
  const typed = tableOf(values, key)

  return {
    title: label,
    rows: tableOf(worked, key).flatMap((row, index) => {
      const heading = cell.parse(typed[index]?.id)

      return heading === "" || isWaiting(heading)
        ? []
        : [
            {
              heading,
              entries: columns
                .filter((column) => column.systemFilled && column.key !== "id")
                .map((column) => ({
                  label: column.label,
                  value: cell.parse(row[column.key]),
                })),
            },
          ]
    }),
  }
}

// The same for a table that holds nothing but results. Its rows go by their first column.
export function workedTableOf(
  { key, label, columns: [first, ...others] }: WorkedTable,
  worked: JsonObject
): SentTable {
  return {
    title: label,
    rows: first
      ? tableOf(worked, key).map((row) => ({
          heading: cell.parse(row[first.key]),
          entries: others.map((column) => ({
            label: column.label,
            value: cell.parse(row[column.key]),
          })),
        }))
      : [],
  }
}
