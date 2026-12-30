import type { JsonObject } from "@imhogen/engine/db/schema"
import { isWaiting } from "@imhogen/engine/fields/kept-ids"
import type { TableField } from "@imhogen/engine/tools/define-tool"

import type {
  AlsoSent,
  CandidateSuggestion,
  SentAnswers,
  SentRow,
} from "@/lib/ai-check"
import { textOf } from "@/lib/cell-values"
import { tableOf } from "@/lib/gate"

// Small parts that the rules of an AI helper are put together from
// (workbooks/<workbook>/ai-check.ts). Pure functions: they run in the browser too.

// A helper never says that something is safe.
export const NEVER_SAFE = ["safe", "safely", "harmless"] as const

const escaped = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

// Whether a text names an ID or a name as a whole, in any case.
export const namesWhole = (text: string, name: string) =>
  name.trim() !== "" &&
  new RegExp(
    `(?<![\\p{L}\\p{N}_-])${escaped(name.trim())}(?![\\p{L}\\p{N}_-])`,
    "iu"
  ).test(text)

// A word that starts with a letter, such as EQ-07 or P4.1, whose digits are no number.
const idLike = /\p{L}[\p{L}\p{N}]*(?:[-.][\p{L}\p{N}]+)*/gu

export const hasNumber = (text: string) => /\d/.test(text.replace(idLike, " "))

// Whether a suggestion is about a row of this table and one of these cells.
export const isOnCell = (
  { tableKey, rowId, held }: CandidateSuggestion,
  table: string,
  ...columns: readonly string[]
) =>
  tableKey === table &&
  rowId !== null &&
  columns.some((column) => column in held)

// The row a suggestion is about, as it was sent.
export const sentRowOf = (
  { tableKey, rowId }: Pick<CandidateSuggestion, "tableKey" | "rowId">,
  { screen }: SentAnswers
): SentRow | undefined =>
  (screen.tables[tableKey] ?? []).find(({ key }) => key === rowId)

export const otherRowsOf = (
  { otherScreens }: SentAnswers,
  toolId: string,
  table: string
): readonly SentRow[] => otherScreens[toolId]?.tables[table] ?? []

type Results = NonNullable<AlsoSent["results"]>[number]

const NOTHING = "-"

// What the app works out in the rows of a table, as the screen shows it. `worked` is what
// the live values of the screen give (lib/live-values.ts), row for row. A row that waits
// for its ID is not sent.
export const workedColumns = (
  { key, label, columns, fixedRows }: TableField,
  { values, worked }: { values: JsonObject; worked: JsonObject },
  rowName = "id"
): Results => {
  const rows = tableOf(values, key)
  const results = columns.filter(({ systemFilled }) => systemFilled)

  return {
    title: `${label}, worked out`,
    rows: tableOf(worked, key).flatMap((row, index) => {
      const heading =
        textOf(rows[index]?.[rowName]) ?? fixedRows?.[index]?.[rowName] ?? ""

      return heading === "" || isWaiting(heading)
        ? []
        : [
            {
              heading,
              entries: results.flatMap((column) => {
                const value = textOf(row[column.key])

                return value === undefined || value === NOTHING
                  ? []
                  : [{ label: column.label, value }]
              }),
            },
          ]
    }),
  }
}
