import { z } from "zod"

import type { JsonObject, JsonValue } from "../db/schema"
import type { Column, Field } from "../tools/define-tool"
import { moneyText } from "./money"
import { isUsed } from "./used-cells"

// An amount as a number, whether stored as one or shown as text, such as
// "GHS 94,400.00". Undefined for anything else.
const amount = z
  .union([
    z.number().refine(Number.isFinite),
    z
      .string()
      .transform((text) => text.replace(/[^0-9.-]/g, ""))
      .refine((digits) => digits !== "" && Number.isFinite(Number(digits)))
      .transform(Number),
  ])
  .optional()
  .catch(undefined)

// An amount held as a number or as shown text, such as "GHS 94,400.00", as a
// number. Undefined for anything else.
export function amountOf(value: JsonValue | undefined): number | undefined {
  return amount.parse(value)
}

// A table's rows: anything that is not a row is an empty one.
const tableRows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

// A share, in percent, of a total, to the pesewa. Undefined while either is
// missing.
export function computedAmount(
  percentage: JsonValue | undefined,
  total: JsonValue | undefined
): number | undefined {
  const share = amount.parse(percentage)
  const of = amount.parse(total)

  return share === undefined || of === undefined
    ? undefined
    : Math.round(of * share) / 100
}

// Two amounts multiplied, to the pesewa, such as a quantity times a unit
// price. Undefined while either is missing.
export function computedProduct(
  times: JsonValue | undefined,
  by: JsonValue | undefined
): number | undefined {
  const left = amount.parse(times)
  const right = amount.parse(by)

  return left === undefined || right === undefined
    ? undefined
    : Math.round(left * right * 100) / 100
}

export function hasComputedColumns(fields: readonly Field[]) {
  return fields.some(
    (field) =>
      field.type === "table" &&
      field.columns.some((column) => column.computed !== undefined)
  )
}

const day = z.iso.date().optional().catch(undefined)

// The weekdays, Monday to Friday, from one YYYY-MM-DD day to another, both
// counted, such as 15 for a three-week phase. Undefined while either day is
// missing, or the end is before the start.
export function weekdaysBetween(
  from: JsonValue | undefined,
  to: JsonValue | undefined
): number | undefined {
  const start = day.parse(from)
  const end = day.parse(to)

  if (!start || !end || end < start) {
    return undefined
  }

  const dayMs = 24 * 60 * 60 * 1000
  const first = Date.parse(`${start}T00:00:00Z`)
  const total = Math.round((Date.parse(`${end}T00:00:00Z`) - first) / dayMs) + 1
  const weekday = new Date(first).getUTCDay()

  // Whole weeks hold five weekdays each; the days left over are counted one
  // by one from the start's day of the week.
  let days = Math.floor(total / 7) * 5

  for (let offset = 0; offset < total % 7; offset++) {
    const each = (weekday + offset) % 7

    if (each !== 0 && each !== 6) {
      days++
    }
  }

  return days
}

// The calendar days from one YYYY-MM-DD day to another, the end minus the
// start, such as 9 from the 1st to the 10th. Undefined while either day is
// missing, or the end is before the start.
export function daysBetween(
  from: JsonValue | undefined,
  to: JsonValue | undefined
): number | undefined {
  const start = day.parse(from)
  const end = day.parse(to)

  if (!start || !end || end < start) {
    return undefined
  }

  const dayMs = 24 * 60 * 60 * 1000

  return Math.round(
    (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / dayMs
  )
}

// A number as typed, with a % after it allowed, such as "100 %" or "12.5".
const typedNumber = z
  .union([z.number().refine(Number.isFinite), z.string()])
  .transform((value) => {
    const text = String(value).trim()
    const match = /^(-?\d+(?:\.\d+)?)\s*(%?)$/.exec(text)

    return match
      ? { number: Number(match[1]), percent: match[2] === "%" }
      : null
  })
  .catch(null)

// One typed number less another, such as "90 %" for "100%" less "10%", to
// two places, with a % when either has one, and a + before a rise when
// `signed`, such as "+1.5". Empty unless both read as numbers.
export function differenceText(
  of: JsonValue | undefined,
  less: JsonValue | undefined,
  signed = false
): string {
  const left = typedNumber.parse(of)
  const right = typedNumber.parse(less)

  if (!left || !right) {
    return ""
  }

  const difference = Math.round((left.number - right.number) * 100) / 100

  const shown = signed && difference > 0 ? `+${difference}` : String(difference)

  return left.percent || right.percent ? `${shown} %` : shown
}

// A number of days as the sheet writes it, such as "15 Days" or "1 Day".
export function daysText(days: number): string {
  return `${days} ${days === 1 ? "Day" : "Days"}`
}

// Whether a column is worked out as working days, so what it adds up to is
// shown in days, not money.
export function countsDays(column: Column | undefined): boolean {
  return column?.computed !== undefined && "weekdaysFrom" in column.computed
}

// A part of a joined cell: text as it is, a column of the row, a field of
// the tool, or the row's number padded to `rowNumber` digits, such as "01".
type Part =
  | { text: string }
  | { column: string }
  | { field: string }
  | { rowNumber: number }

// A cell or field as text, trimmed, such as 100 as "100". Empty for
// anything else.
const partText = z
  .union([z.string(), z.number().refine(Number.isFinite)])
  .transform((value) => String(value).trim())
  .catch("")

// The parts joined in order, such as "MSL-FB-100-A00 Base Frame" for
// D6.5.1's file name, or "RND-MSL-01" for RND.D1.3's first asset. Empty
// while any column or field part is. `index` is the row's place, 0 first.
export function joinedText(
  parts: readonly Part[],
  row: JsonObject,
  values: JsonObject,
  index = 0
): string {
  const texts = parts.map((part) => {
    if ("text" in part) {
      return { text: part.text, given: true }
    }

    if ("rowNumber" in part) {
      return {
        text: String(index + 1).padStart(part.rowNumber, "0"),
        given: true,
      }
    }

    const text = partText.parse(
      "column" in part ? row[part.column] : values[part.field]
    )

    return { text, given: text !== "" }
  })

  return texts.every((each) => each.given)
    ? texts.map((each) => each.text).join("")
    : ""
}

// How far a row's select cells have come, such as D6.5.3's "Ready for QA"
// once every phase is Done or N/A, "Not Started" while every one is Pending
// or empty, and "In Progress" between.
export function statusText(
  rule: {
    statusOf: readonly string[]
    done: readonly string[]
    notStarted: string
    says: { done: string; started: string; notStarted: string }
  },
  row: JsonObject
): string {
  const cells = rule.statusOf.map((key) => partText.parse(row[key]))

  if (cells.every((cell) => rule.done.includes(cell))) {
    return rule.says.done
  }

  return cells.every((cell) => cell === "" || cell === rule.notStarted)
    ? rule.says.notStarted
    : rule.says.started
}

// A number field as a number, whether stored as one or still typed as
// text, such as "256" or "1e3". Undefined while empty or not a number.
const loadNumber = z
  .union([z.number(), z.string().trim().min(1).transform(Number)])
  .pipe(z.number().refine(Number.isFinite))
  .optional()
  .catch(undefined)

// The band the product of a tool's number fields falls in, such as
// RND.D1.1's "Critical load" for a 3840 by 2160 render at 256 samples: the
// first of `over`, highest first, the product is more than, else
// `otherwise`. Empty while any field is not a number.
export function loadText(
  rule: {
    loadOf: readonly string[]
    over: readonly { value: number; says: string }[]
    otherwise: string
  },
  values: JsonObject
): string {
  const numbers = rule.loadOf.map((key) => loadNumber.parse(values[key]))

  if (numbers.some((each) => each === undefined)) {
    return ""
  }

  const product = numbers.reduce<number>(
    (total, each) => total * (each ?? 1),
    1
  )

  return rule.over.find((band) => product > band.value)?.says ?? rule.otherwise
}

// Whether every one of a tool's fields is filled in, such as RND.D1.3's
// Naming Validation Status: `says` once the three prefix fields are,
// `otherwise` while any is empty.
export function filledText(
  rule: { filledOf: readonly string[]; says: string; otherwise: string },
  values: JsonObject
): string {
  return rule.filledOf.every((key) => partText.parse(values[key]) !== "")
    ? rule.says
    : rule.otherwise
}

// Words that stand in for an answer nobody has given yet, in any case and as
// whole words, or a cell that holds only "?" or "-".
const standIn =
  /(?<![\p{L}\p{N}_])(tbd|tbc|tba|to\s+be\s+(determined|confirmed|decided))(?![\p{L}\p{N}_])|^[?-]$/iu

export const isStandIn = (text: string) => standIn.test(text.trim())

// The words themselves, as they were typed, or nothing where there are none.
export const standInOf = (text: string): string | undefined =>
  standIn.exec(text.trim())?.[0]

// Whether every one of the named columns of a row is filled in, such as
// Academy's Mapped? on a life phase: `says` once they are, `otherwise` while
// any is empty or only spaces, or, with `noStandIns`, says something like TBD.
// Of the table's `columns`, one the row does not use (`usedWhen`) is not asked
// for.
export function rowFilledText(
  rule: {
    rowFilled: readonly string[]
    says: string
    otherwise: string
    noStandIns?: boolean
  },
  row: JsonObject,
  columns: readonly Pick<Column, "key" | "usedWhen">[] = []
): string {
  const isFilled = (key: string) => {
    const text = partText.parse(row[key])

    return text !== "" && !(rule.noStandIns && isStandIn(text))
  }

  return rule.rowFilled.every(
    (key) =>
      !isUsed(
        columns.find((column) => column.key === key),
        row
      ) || isFilled(key)
  )
    ? rule.says
    : rule.otherwise
}

// From one number to another, both counted, such as 5 for weeks 12 to 16.
// Undefined while either is missing, or the last is before the first.
export function countBetween(
  first: JsonValue | undefined,
  last: JsonValue | undefined
): number | undefined {
  const from = loadNumber.parse(first)
  const to = loadNumber.parse(last)

  return from === undefined || to === undefined || to < from
    ? undefined
    : to - from + 1
}

// How one computed column is worked out: working days between two dates,
// or an amount from two others.
type Rule =
  | { key: string; kind: "joined"; joined: readonly Part[] }
  | {
      key: string
      kind: "filled"
      filledOf: readonly string[]
      says: string
      otherwise: string
    }
  | {
      key: string
      kind: "load"
      loadOf: readonly string[]
      over: readonly { value: number; says: string }[]
      otherwise: string
    }
  | {
      key: string
      kind: "status"
      statusOf: readonly string[]
      done: readonly string[]
      notStarted: string
      says: { done: string; started: string; notStarted: string }
    }
  | {
      key: string
      kind: "rowFilled"
      rowFilled: readonly string[]
      says: string
      otherwise: string
      noStandIns?: boolean
    }
  | { key: string; kind: "count"; countedFrom: string; to: string }
  | { key: string; kind: "weekdays"; weekdaysFrom: string; to: string }
  | { key: string; kind: "days"; daysFrom: string; to: string }
  | {
      key: string
      kind: "difference"
      difference: string
      less: string
      signed?: true
    }
  | {
      key: string
      kind: "amount"
      times: string
      by: string
      currency?: string
      share: boolean
      inRow: boolean
    }

// Every table's rows with their computed cells worked out (`computed`), as
// `shown` text, such as "GHS 37,760.00", or as numbers for storing. A cell
// whose inputs are missing is left empty. Only the tables with such columns.
export function computedCells(
  fields: readonly Field[],
  values: JsonObject,
  as: "shown" | "stored" = "shown"
): JsonObject {
  const result: JsonObject = {}

  for (const field of fields) {
    if (field.type !== "table") {
      continue
    }

    const computed = field.columns.flatMap((column): Rule[] => {
      const rule = column.computed

      if (!rule) {
        return []
      }

      if ("weekdaysFrom" in rule) {
        return [{ key: column.key, kind: "weekdays", ...rule }]
      }

      if ("daysFrom" in rule) {
        return [{ key: column.key, kind: "days", ...rule }]
      }

      if ("difference" in rule) {
        return [{ key: column.key, kind: "difference", ...rule }]
      }

      if ("joined" in rule) {
        return [{ key: column.key, kind: "joined", joined: rule.joined }]
      }

      if ("statusOf" in rule) {
        return [{ key: column.key, kind: "status", ...rule }]
      }

      if ("loadOf" in rule) {
        return [{ key: column.key, kind: "load", ...rule }]
      }

      if ("filledOf" in rule) {
        return [{ key: column.key, kind: "filled", ...rule }]
      }

      if ("rowFilled" in rule) {
        return [{ key: column.key, kind: "rowFilled", ...rule }]
      }

      if ("countedFrom" in rule) {
        return [{ key: column.key, kind: "count", ...rule }]
      }

      // A percentage column is a share of `by`; any other is multiplied by
      // it. `by` is a column of the same row when the table has one, such
      // as D3.4's Unit Price, or else a field of the tool, such as D3.1's
      // Total Project Value.
      return [
        {
          key: column.key,
          kind: "amount",
          ...rule,
          share:
            field.columns.find((each) => each.key === rule.times)?.type ===
            "percentage",
          inRow: field.columns.some((each) => each.key === rule.by),
        },
      ]
    })

    if (computed.length === 0) {
      continue
    }

    // SAFETY: z.json() parses to JSON values, which is what a JsonObject holds.
    const rows = tableRows.parse(values[field.key]) as JsonObject[]

    result[field.key] = rows.map((row, index) => {
      const next: JsonObject = { ...row }

      for (const column of computed) {
        if (column.kind === "joined") {
          // Read from the row as worked out so far, so a part can be a
          // computed column before this one.
          const text = joinedText(column.joined, next, values, index)

          next[column.key] = as === "stored" && text === "" ? null : text

          continue
        }

        if (column.kind === "load") {
          const text = loadText(column, values)

          next[column.key] = as === "stored" && text === "" ? null : text

          continue
        }

        if (column.kind === "filled") {
          next[column.key] = filledText(column, values)

          continue
        }

        if (column.kind === "rowFilled") {
          next[column.key] = rowFilledText(column, row, field.columns)

          continue
        }

        if (column.kind === "count") {
          const count = countBetween(row[column.countedFrom], row[column.to])

          next[column.key] =
            as === "stored"
              ? (count ?? null)
              : count === undefined
                ? ""
                : String(count)

          continue
        }

        if (column.kind === "status") {
          next[column.key] = statusText(column, row)

          continue
        }

        if (column.kind === "weekdays") {
          const days = weekdaysBetween(row[column.weekdaysFrom], row[column.to])

          next[column.key] =
            as === "stored"
              ? (days ?? null)
              : days === undefined
                ? ""
                : daysText(days)

          continue
        }

        if (column.kind === "days") {
          const days = daysBetween(row[column.daysFrom], row[column.to])

          next[column.key] =
            as === "stored"
              ? (days ?? null)
              : days === undefined
                ? ""
                : String(days)

          continue
        }

        if (column.kind === "difference") {
          const text = differenceText(
            row[column.difference],
            row[column.less],
            column.signed
          )

          next[column.key] = as === "stored" && text === "" ? null : text

          continue
        }

        const by = column.inRow ? row[column.by] : values[column.by]

        const due = column.share
          ? computedAmount(row[column.times], by)
          : computedProduct(row[column.times], by)

        if (as === "stored") {
          next[column.key] = due ?? null
        } else {
          next[column.key] =
            due === undefined ? "" : moneyText(due, column.currency)
        }
      }

      return next
    })
  }

  return result
}

// What a table's column adds up to, to two places.
export function columnSum(rows: JsonValue | undefined, column: string): number {
  // SAFETY: z.json() parses to JSON values, which is what a JsonObject holds.
  const parsed = tableRows.parse(rows) as JsonObject[]

  const sum = parsed.reduce(
    (total, row) => total + (amount.parse(row[column]) ?? 0),
    0
  )

  return Math.round(sum * 100) / 100
}
