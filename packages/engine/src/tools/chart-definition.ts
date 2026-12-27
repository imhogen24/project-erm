import { z } from "zod"

// What a definition says about a chart, and what it may not say. The drawing is in
// fields/chart.ts, and how a screen asks for one in docs/ACADEMY_STUDIOS/_.md.

const text = z.string().trim().min(1)

export const chartParts = <Key extends z.ZodType<string>>(key: Key) => ({
  kind: z.literal("chart"),
  // Fields of the screen, by their keys: the table whose rows are the points, and the
  // number field that holds the limit.
  from: z.strictObject({ rows: key.optional(), limit: key.optional() }),
  // In place of `from.rows`, for a list the app works out: the app's own function
  // gives it under the chart's key, each entry with a name and its numbers. These are
  // the fields it is worked out from.
  worksFrom: z.array(key).min(1).optional(),
  // The column whose text stands under a point, an ID the app numbers too. A list has
  // no columns to read a label from, so there each label is given here.
  name: z.strictObject({ column: key, label: text.optional() }),
  series: z
    .array(
      z.strictObject({
        column: key,
        as: z.enum(["bars", "line"]),
        label: text.optional(),
      })
    )
    .min(1, "A chart draws at least one series")
    .max(3, "A chart draws at most three series"),
  unit: text.optional(),
  // From one of `number`, `column` and the field `from.limit`.
  limit: z
    .strictObject({
      name: text,
      number: z.number().optional(),
      column: key.optional(),
      side: z.enum(["atMost", "atLeast"], {
        error: "A chart's limit says its side, atMost or atLeast",
      }),
    })
    .optional(),
})

type Chart = {
  key: string
  from: { rows?: string; limit?: string }
  worksFrom?: string[]
  name: { column: string; label?: string }
  series: { column: string; label?: string }[]
  limit?: { number?: number; column?: string }
}

type Named = { key: string; type: string; columns?: unknown[] }

const columnsOf = z
  .array(
    z.object({
      key: z.string(),
      type: z.string(),
      numbered: z.unknown().optional(),
    })
  )
  .catch([])

// The app works out an amount as currency, and a count or a number of days as a
// number. A difference is text, such as "90 %".
const numbers = ["number", "currency", "percentage"]

const names = [
  "text",
  "longText",
  "number",
  "date",
  "select",
  "email",
  "time",
  "percentage",
  "currency",
]

// What is wrong with what a chart names, in words, or undefined.
export function chartProblem(
  fields: readonly Named[],
  { key, from, worksFrom, name, series, limit }: Chart
): string | undefined {
  const named = (wanted: string) => fields.find((each) => each.key === wanted)

  const problem = (says: string) => `The chart "${key}" ${says}`

  if ((from.rows === undefined) === (worksFrom === undefined)) {
    return problem(
      "is drawn from one of a table (from.rows) and a list the app works out (worksFrom)"
    )
  }

  const missing = worksFrom?.find((each) => !named(each))

  if (missing !== undefined) {
    return problem(`works from "${missing}", which is no field of the screen`)
  }

  if (from.rows === undefined) {
    if ([name, ...series].some(({ label }) => label === undefined)) {
      return problem(
        "is drawn from a list the app works out, so its name and each series need a label"
      )
    }
  } else {
    if (named(from.rows)?.type !== "table") {
      return problem(`draws "${from.rows}", which is no table of the screen`)
    }

    const columns = columnsOf.parse(named(from.rows)?.columns)

    const column = (wanted: string) =>
      columns.find((each) => each.key === wanted)

    const title = column(name.column)

    if (!title) {
      return problem(
        `names its points by "${name.column}", which is no column of the table`
      )
    }

    if (!names.includes(title.type)) {
      return problem(
        `names its points by "${name.column}", which holds no text`
      )
    }

    const limited = limit?.column === undefined ? [] : [limit.column]

    for (const wanted of [...series.map((each) => each.column), ...limited]) {
      const found = column(wanted)

      if (!found) {
        return problem(`reads "${wanted}", which is no column of the table`)
      }

      if (!numbers.includes(found.type) || found.numbered) {
        return problem(`reads "${wanted}", a column that holds no number`)
      }
    }
  }

  const limits = [limit?.number, limit?.column, from.limit].filter(
    (each) => each !== undefined
  )

  if (limits.length !== (limit ? 1 : 0)) {
    return problem(
      "takes its limit from one of a number, a column and a field (from.limit), and gives it a name and a side"
    )
  }

  if (from.limit !== undefined) {
    const field = named(from.limit)

    if (!field) {
      return problem(
        `takes its limit from "${from.limit}", which is no field of the screen`
      )
    }

    if (!numbers.includes(field.type)) {
      return problem(
        `takes its limit from "${from.limit}", a field that holds no number`
      )
    }
  }

  return undefined
}
