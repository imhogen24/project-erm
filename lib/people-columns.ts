import { z } from "zod"

import type { Field, FormValues, TableField } from "@/lib/tool-definition"

const rows = z.array(z.record(z.string(), z.unknown()).catch({})).catch([])

const name = z.string().trim().catch("")

type Source = { field: string; column: string }

// Where a select column takes its people from another column of the same
// record, such as D4.3's 3.0 engineers from its 2.0 roster.
function columnSource(column: TableField["columns"][number]): Source | null {
  return column.type === "select" && column.optionsFromPeople?.from === "column"
    ? column.optionsFromPeople
    : null
}

// The fields whose cells such selects list, so the form follows them as
// they are typed.
export function peopleColumnSources(fields: readonly Field[]): string[] {
  return [
    ...new Set(
      fields.flatMap((field) =>
        field.type === "table"
          ? field.columns.flatMap((column) => {
              const source = columnSource(column)

              return source ? [source.field] : []
            })
          : []
      )
    ),
  ]
}

// The names `column` of the `field` table holds, in order, each once.
export function namesIn<Value>(
  values: Readonly<Record<string, Value>>,
  source: Source
): string[] {
  return [
    ...new Set(
      rows
        .parse(values[source.field])
        .map((row) => name.parse(row[source.column]))
        .filter((each) => each !== "")
    ),
  ]
}

// The table with each select of a "column" source listing the names the
// record holds there now, before its own options. The same table when it
// has none.
export function withColumnPeople(
  table: TableField,
  values: FormValues
): TableField {
  if (!table.columns.some((column) => columnSource(column))) {
    return table
  }

  return {
    ...table,
    columns: table.columns.map((column) => {
      const source = columnSource(column)

      if (!source || column.type !== "select") {
        return column
      }

      const names = namesIn(values, source)

      return {
        ...column,
        options: [
          ...names.filter((each) => !column.options.includes(each)),
          ...column.options,
        ],
      }
    }),
  }
}

// Each pick, of a "column" source, of a name the source no longer holds,
// such as a D6.5.1 Key D variant whose Key A code was removed, by its table,
// row and column. None when every pick is held.
export function stalePicks<Value>(
  fields: readonly Field[],
  values: Readonly<Record<string, Value>>
): { table: string; row: number; column: string }[] {
  return fields.flatMap((field) => {
    if (field.type !== "table") {
      return []
    }

    const picks = field.columns.flatMap((column) => {
      const source = columnSource(column)

      return source && column.type === "select"
        ? [
            {
              key: column.key,
              held: [...namesIn(values, source), ...column.options],
            },
          ]
        : []
    })

    return rows.parse(values[field.key]).flatMap((row, index) =>
      picks.flatMap(({ key, held }) => {
        const picked = name.parse(row[key])

        return picked !== "" && !held.includes(picked)
          ? [{ table: field.key, row: index, column: key }]
          : []
      })
    )
  })
}
