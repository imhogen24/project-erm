import { z } from "zod"

import type { JsonObject, JsonValue } from "../db/schema"
import type { ChartField, Field, TableField } from "../tools/define-tool"

import { amountOf } from "./computed-columns"
import { fixedValue, rowNumber } from "./fixed-rows"
import { isWaiting } from "./kept-ids"
import { shownDay } from "./shown-day"
import { isUsed } from "./used-cells"
import type { FormValues } from "./values"

// What a chart shows, worked out from its definition and the answers: its points, its
// axis, its limit and which values are on the wrong side of it. The screen and the PDF
// draw only what this gives, laid out by fields/chart-layout.ts.

export type ChartSeries = { label: string; as: "bars" | "line" }

export type ChartPoint = {
  name: string
  // One for each series. A gap is undefined.
  values: ({ value: number; isWrong: boolean } | undefined)[]
  limit?: number
}

export type ChartAxis = {
  bottom: number
  top: number
  step: number
  // From the bottom to the top.
  ticks: number[]
}

export type ChartDrawing = {
  kind: "chart"
  // What the names of the points are, such as "WS ID".
  nameLabel: string
  series: ChartSeries[]
  unit?: string
  // None when no row has a number, and then nothing is drawn.
  points: ChartPoint[]
  axis: ChartAxis
  // None when no point has a limit.
  limit?: {
    name: string
    // When every point has the same.
    number?: number
    // What a value on the wrong side is, such as "Over Takt Time".
    wrong: string
  }
}

const rowsIn = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const text = z
  .union([z.string(), z.number()])
  .transform((value) => String(value).trim())
  .catch("")

const nothing = z.union([
  z.undefined(),
  z.null(),
  z.string().trim().length(0),
  z.array(z.json()).length(0),
  z.strictObject({}),
])

const isBlank = (value: JsonValue | undefined) =>
  nothing.safeParse(value).success

// Far beyond any measure, where adding and dividing go wrong.
const MOST = 1e100

// A number without what adding decimals leaves behind, or undefined.
function numberIn(value: JsonValue | undefined): number | undefined {
  const number = amountOf(value)

  if (number === undefined || Math.abs(number) > MOST) {
    return undefined
  }

  return Math.abs(number) < 1 / MOST ? 0 : Number(number.toPrecision(12))
}

const sixDecimals = (value: number) => Number(value.toFixed(6))

export function isWrongSide(
  value: number,
  limit: number | undefined,
  side: "atMost" | "atLeast"
): boolean {
  if (limit === undefined) {
    return false
  }

  const [drawn, allowed] = [sixDecimals(value), sixDecimals(limit)]

  return side === "atMost" ? drawn > allowed : drawn < allowed
}

const STEPS = [1, 2, 5]

const MOST_STEPS = 6

// `count` steps of `factor` times ten to the `power`, with no rest of a decimal: a
// small step is divided, since 6 / 10 is 0.6 and 6 * 0.1 is not.
const stepsOf = (count: number, factor: number, power: number) =>
  // Adding 0 makes a minus zero plain.
  (power < 0 ? (count * factor) / 10 ** -power : count * factor * 10 ** power) +
  0

// The axis for these numbers, the limit among them. With bars it always has zero, and
// so it does when all are the same.
export function axisOf(
  numbers: readonly number[],
  hasBars: boolean
): ChartAxis {
  const all = numbers.map((each) => Number(each.toPrecision(12)))
  const isFlat = all.every((each) => each === all[0])
  const shown = hasBars || isFlat ? [0, ...all] : all
  const low = shown.reduce((least, each) => Math.min(least, each), Infinity)
  const high = shown.reduce((most, each) => Math.max(most, each), -Infinity)

  if (low === high) {
    return { bottom: 0, top: 1, step: 1, ticks: [0, 1] }
  }

  // Smaller than any step that could do.
  let power = Math.floor(Math.log10((high - low) / MOST_STEPS)) - 1

  for (;;) {
    for (const factor of STEPS) {
      const inSteps = (value: number, round: (steps: number) => number) => {
        const steps = stepsOf(1, factor, power)
        const exact = value / steps
        const near = Math.round(exact)

        // 0.6 / 0.2 is a hair less than 3.
        return Math.abs(exact - near) <= Math.max(1e-9, Math.abs(exact) * 1e-14)
          ? near
          : round(exact)
      }

      const first = inSteps(low, Math.floor)
      const last = inSteps(high, Math.ceil)

      if (last - first <= MOST_STEPS) {
        const ticks = Array.from({ length: last - first + 1 }, (_, index) =>
          stepsOf(first + index, factor, power)
        )

        return {
          bottom: ticks[0]!,
          top: ticks.at(-1)!,
          step: stepsOf(1, factor, power),
          ticks,
        }
      }
    }

    power += 1
  }
}

type Read = {
  name: string
  numbers: (number | undefined)[]
  limit: number | undefined
}

function tableRows(
  table: TableField,
  chart: ChartField,
  value: JsonValue | undefined
): Read[] {
  const column = (key: string) => table.columns.find((each) => each.key === key)
  const title = column(chart.name.column)

  return rowsIn.parse(value).flatMap((saved, index): Read[] => {
    const row = { ...saved, ...table.fixedRows?.[index] }

    const number = (key: string) =>
      isUsed(column(key), row) ? numberIn(row[key]) : undefined

    const id = title && rowNumber(title, index, row)

    const name =
      id === undefined
        ? isUsed(title, row)
          ? text.parse(row[chart.name.column])
          : ""
        : isWaiting(id)
          ? ""
          : id

    const numbers = chart.series.map((each) => number(each.column))

    // What the app starts or fills a row with says nothing yet.
    const isFilledIn = table.columns.some(
      (each) =>
        fixedValue(table, index, each.key) !== undefined ||
        (!each.numbered &&
          !each.systemFilled &&
          !each.inherited &&
          !("startsToday" in each && each.startsToday) &&
          isUsed(each, row) &&
          !isBlank(row[each.key]) &&
          (each.startsAs === undefined ||
            String(row[each.key]) !== each.startsAs))
    )

    // A name the app copied from elsewhere is one, but an ID it gave is not, and a
    // name put together from other cells is empty until they are filled in.
    const isNamed =
      name !== "" &&
      id === undefined &&
      title?.systemFilled === true &&
      title.computed === undefined

    // A sum of nothing is 0.
    const hasNumber = numbers.some((each) => each !== undefined && each !== 0)

    if (!isFilledIn && !isNamed && !hasNumber) {
      return []
    }

    return [
      {
        name:
          title?.type === "date" && id === undefined ? shownDay(name) : name,
        numbers,
        limit:
          chart.limit?.column === undefined
            ? undefined
            : number(chart.limit.column),
      },
    ]
  })
}

function listRows(chart: ChartField, value: JsonValue | undefined): Read[] {
  return rowsIn.parse(value).flatMap((row): Read[] => {
    const name = text.parse(row[chart.name.column])
    const numbers = chart.series.map(({ column }) => numberIn(row[column]))

    return name === "" && numbers.every((each) => each === undefined)
      ? []
      : [
          {
            name,
            numbers,
            limit: chart.limit?.column
              ? numberIn(row[chart.limit.column])
              : undefined,
          },
        ]
  })
}

const NOTHING: ChartAxis = { bottom: 0, top: 1, step: 1, ticks: [0, 1] }

// The chart of the answers with everything the app works out among them
// (fields/with-live.ts).
export function chartOf(
  fields: readonly Field[],
  chart: ChartField,
  values: Readonly<FormValues | JsonObject>
): ChartDrawing {
  // SAFETY: what a form and a record hold is JSON, and each part is read through a
  // schema that takes anything.
  const answers = values as JsonObject
  const table = fields.find(({ key }) => key === chart.from.rows)
  const isTable = table?.type === "table"

  const column = (key: string) =>
    isTable ? table.columns.find((each) => each.key === key)?.label : undefined

  const read = isTable
    ? tableRows(table, chart, answers[table.key])
    : listRows(chart, answers[chart.key])

  const { limit } = chart

  const forAll =
    limit?.number ??
    (chart.from.limit === undefined
      ? undefined
      : numberIn(answers[chart.from.limit]))

  const points = read.map(({ name, numbers, limit: own }): ChartPoint => {
    const allowed = limit?.column === undefined ? forAll : own

    return {
      name: name === "" ? "-" : name,
      values: numbers.map((value) =>
        value === undefined
          ? undefined
          : {
              value,
              isWrong:
                limit !== undefined && isWrongSide(value, allowed, limit.side),
            }
      ),
      ...(allowed !== undefined && { limit: allowed }),
    }
  })

  const drawn = {
    kind: "chart" as const,
    nameLabel: chart.name.label ?? column(chart.name.column) ?? "",
    series: chart.series.map(({ column: key, as, label }) => ({
      label: label ?? column(key) ?? key,
      as,
    })),
    ...(chart.unit !== undefined && { unit: chart.unit }),
  }

  const numbers = points.flatMap(({ values: each }) =>
    each.flatMap((value) => (value ? [value.value] : []))
  )

  if (numbers.length === 0) {
    return { ...drawn, points: [], axis: NOTHING }
  }

  const limits = points.flatMap((point) => point.limit ?? [])

  return {
    ...drawn,
    points,
    axis: axisOf(
      [...numbers, ...limits],
      chart.series.some(({ as }) => as === "bars")
    ),
    ...(limit &&
      limits.length > 0 && {
        limit: {
          name: limit.name,
          ...(limits.every((each) => each === limits[0]) && {
            number: limits[0],
          }),
          wrong: `${limit.side === "atMost" ? "Over" : "Below"} ${limit.name}`,
        },
      }),
  }
}

const textWith = (decimals: number) => {
  const format = new Intl.NumberFormat("en-US", {
    maximumFractionDigits: decimals,
  })

  return (value: number) => {
    const said = format.format(value)

    return said === "-0" ? "0" : said
  }
}

// A value at its bar or point, such as "2,500", "4.51" or "11.8".
export const valueText = textWith(2)

// A step of the axis or a limit, where rounding to 2 decimals could say another
// number.
export const exactText = textWith(10)

// Such as "Takt Time 25", or "Takt Time" where the rows have different ones.
export const limitText = ({
  name,
  number,
}: NonNullable<ChartDrawing["limit"]>) =>
  number === undefined ? name : `${name} ${exactText(number)}`

export type ChartKey =
  | { mark: "series"; index: number; as: ChartSeries["as"]; label: string }
  | { mark: "limit" | "wrong"; label: string }

// The legend above a chart. A series with no number at any point is left out while the
// others keep their colours. One shown series without a limit has none, as the label of
// the box says it.
export function legendOf({ series, limit, points }: ChartDrawing): ChartKey[] {
  const shown = series.flatMap(({ label, as }, index) =>
    points.some(({ values }) => values[index] !== undefined)
      ? [{ mark: "series" as const, index, as, label }]
      : []
  )

  if (points.length === 0 || (shown.length < 2 && !limit)) {
    return []
  }

  const isAnyWrong = points.some(({ values }) =>
    values.some((value) => value?.isWrong)
  )

  return [
    ...shown,
    ...(limit ? [{ mark: "limit" as const, label: limitText(limit) }] : []),
    ...(limit && isAnyWrong
      ? [{ mark: "wrong" as const, label: limit.wrong }]
      : []),
  ]
}
