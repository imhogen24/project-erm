import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { addDays } from "@imhogen/engine/fields/follow-dates"
import { z } from "zod"

// How the calibration of an instrument stands on a day, apart from any screen: the
// register judges its rows on the report date, and a reading is judged on its own.
// Whole calendar days in UTC, never hours.

export const VALID = "VALID — DEPLOY"

export const EXPIRED = "EXPIRED — DO NOT DEPLOY"

export const REPLACED = "REPLACED"

export type CalibrationStatus = typeof VALID | typeof EXPIRED | typeof REPLACED

// No later day can be written as YYYY-MM-DD.
const LAST_DAY = "9999-12-31"

const dayIn = z.iso.date().optional().catch(undefined)

const wholeDaysIn = z.number().int().positive().optional().catch(undefined)

const text = z.string().catch("")

const DAY = 24 * 60 * 60 * 1000

const placeOf = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY

// The day the certificate of a row runs out, once it has the day of its calibration and
// a whole number of days above 0.
export function nextCalDue({
  lastCal,
  interval,
}: JsonObject): string | undefined {
  const from = dayIn.parse(lastCal)
  const days = wholeDaysIn.parse(interval)

  return from !== undefined &&
    days !== undefined &&
    placeOf(from) + days <= placeOf(LAST_DAY)
    ? addDays(from, days)
    : undefined
}

// The days from `day` until the certificate runs out: 0 on its last day, below 0 after
// it.
export function daysLeftOn(
  row: JsonObject,
  day: JsonValue | undefined
): number | undefined {
  const due = nextCalDue(row)
  const on = dayIn.parse(day)

  return due === undefined || on === undefined
    ? undefined
    : placeOf(due) - placeOf(on)
}

// Whether the certificate of a row held on a day. Its first and its last day both count.
// Undefined while the row or the day cannot tell.
export function calibrationOn(
  row: JsonObject,
  day: JsonValue | undefined
): "held" | "notYet" | "ranOut" | undefined {
  const from = dayIn.parse(row.lastCal)
  const on = dayIn.parse(day)
  const left = daysLeftOn(row, day)

  if (from === undefined || on === undefined || left === undefined) {
    return undefined
  }

  if (on < from) {
    return "notYet"
  }

  return left < 0 ? "ranOut" : "held"
}

// How each row of the register stands on a day, undefined for one that is not finished,
// one calibrated after that day, and for all while there is no day. An expired row is
// replaced once it names a row that is valid itself.
export function calibrationStatuses(
  rows: readonly { row: JsonObject; isFinished: boolean }[],
  day: JsonValue | undefined
): (CalibrationStatus | undefined)[] {
  const on = dayIn.parse(day)

  const left = rows.map(({ row, isFinished }) => {
    if (!isFinished || on === undefined) {
      return undefined
    }

    const lastCal = dayIn.parse(row.lastCal)

    if (lastCal === undefined || lastCal > on) {
      return undefined
    }

    return daysLeftOn(row, on)
  })

  const valid = new Set(
    rows.flatMap(({ row }, index) =>
      (left[index] ?? -1) >= 0 ? [text.parse(row.id)] : []
    )
  )

  return rows.map(({ row }, index) => {
    const days = left[index]

    if (days === undefined) {
      return undefined
    }

    if (days >= 0) {
      return VALID
    }

    const next = text.parse(row.recalibratedAs)

    return next !== "" && valid.has(next) ? REPLACED : EXPIRED
  })
}
