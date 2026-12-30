import type { JsonObject } from "@imhogen/engine/db/schema"

import { numberOf, textOf } from "@/lib/cell-values"
import { tableOf } from "@/lib/gate"
import { rounded } from "@/lib/project-limits"

import { MEASURED, readings } from "./reading-table"

// Which readings of P2.4 stand far from the others of their kind, by the median of the
// distances from the median. One wild value cannot move that, as it moves a mean.

const LEAST_READINGS = 5

// Makes the median distance of ordinary readings as wide as their standard deviation.
const AS_DEVIATION = 1.4826

const MOST_DEVIATIONS = 3.5

export type OddReading = {
  id: string
  value: number
  unit: string
  // Of all readings of its kind, itself among them.
  median: number
  count: number
}

function medianOf(values: readonly number[]): number {
  const sorted = values.toSorted((one, other) => one - other)
  const middle = Math.floor(sorted.length / 2)

  return rounded(
    sorted.length % 2 === 1
      ? sorted[middle]!
      : (sorted[middle - 1]! + sorted[middle]!) / 2
  )
}

type Spread = {
  median: number
  // The places of the values far from it.
  far: number[]
}

// Of one or more values.
export function farFromOthers(values: readonly number[]): Spread {
  const median = medianOf(values)
  const distances = values.map((value) => rounded(Math.abs(value - median)))
  const usual = medianOf(distances)
  const most = rounded(MOST_DEVIATIONS * AS_DEVIATION * usual)

  return {
    median,
    far:
      values.length < LEAST_READINGS || usual === 0
        ? []
        : distances.flatMap((distance, place) =>
            distance > most ? [place] : []
          ),
  }
}

const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ")

// Readings of one kind have the same instrument, parameter and unit. Only those on
// Measured — Pass count, so a flagged one is in no group.
export function oddReadings(payload: JsonObject | undefined): OddReading[] {
  const measured = tableOf(payload, readings.field.key).flatMap((row) => {
    const id = textOf(row.id)
    const value = numberOf(row.value)
    const instrument = textOf(row.instrument)
    const parameter = textOf(row.parameter)
    const unit = textOf(row.unit)

    return row.status === MEASURED &&
      value !== undefined &&
      instrument &&
      parameter &&
      unit
      ? [
          {
            id,
            value,
            unit,
            kind: JSON.stringify([instrument, parameter, unit].map(plain)),
          },
        ]
      : []
  })

  const groups = Map.groupBy(measured, ({ kind }) => kind)

  return [...groups.values()].flatMap((group) => {
    const { median, far } = farFromOthers(group.map(({ value }) => value))

    return far.flatMap((place) => {
      const { id, value, unit } = group[place]!

      return id === undefined
        ? []
        : [{ id, value, unit, median, count: group.length }]
    })
  })
}
