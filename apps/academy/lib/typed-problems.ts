import type { JsonObject } from "@imhogen/engine/db/schema"
import { tableProblems } from "@imhogen/engine/fields/own-rows"
import type { FieldError } from "@imhogen/engine/records/validate"
import type {
  TableField,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"

import { tableOf } from "@/lib/gate"
import { problemsIn, type Around } from "@/lib/live-values"

// Whether somebody wrote something in a row: not what the app fills in, fixes or
// starts it with.
const isWritten = (table: TableField, row: JsonObject, index: number) =>
  table.columns.some(({ key, systemFilled, numbered, startsAs }) => {
    const held = row[key]

    return (
      !systemFilled &&
      !numbered &&
      table.fixedRows?.[index]?.[key] === undefined &&
      held !== undefined &&
      held !== null &&
      held !== "" &&
      held !== startsAs
    )
  })

// What a screen says is wrong as it is typed: what the server would refuse in its
// tables, then the rules of its own. A row nobody has written in says nothing yet,
// and neither does a table of only such rows, but the phase counts them all. All
// that is wrong with a whole table is one message under it.
export function typedProblems(
  toolId: string,
  values: JsonObject,
  { fields }: Pick<ToolDefinition, "fields">,
  around?: Around
): FieldError[] {
  const tables = new Map(
    fields.flatMap((field) =>
      field.type === "table"
        ? [
            [
              field.key,
              tableOf(values, field.key).map((row, index) =>
                isWritten(field, row, index)
              ),
            ] as const,
          ]
        : []
    )
  )

  const found = [
    ...tableProblems(fields, values),
    ...problemsIn(toolId, values, around).filter(
      ({ field, row }) =>
        row !== undefined || (tables.get(field)?.includes(true) ?? true)
    ),
  ].filter(
    ({ field, row }) => row === undefined || (tables.get(field)?.[row] ?? true)
  )

  // By table, in the order they were found.
  const ofTables = new Map<string, string[]>()

  for (const { field, row, message } of found) {
    if (row === undefined) {
      ofTables.set(field, [...(ofTables.get(field) ?? []), message])
    }
  }

  return [
    ...found.filter(({ row }) => row !== undefined),
    ...[...ofTables].map(([field, messages]) => ({
      field,
      message: messages.join(" "),
    })),
  ]
}
