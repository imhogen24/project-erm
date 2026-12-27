import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { ABOVE_ZERO } from "@/lib/calculations"
import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import {
  limitOf,
  NOT_SET,
  numberText,
  rounded,
  withUnit,
} from "@/lib/project-limits"
import { leftText } from "@/lib/total-within"
import { DIMENSIONS, LOCKED, NOTHING } from "@/workbooks/02C/lists"

// The sums and rules of Prelim Layout (02C-P5a.5), on the page as it is typed, on the
// server, in G-3.5 and G-3.6, and in later phases that read the estimated dry mass.

const numberIn = z.number().optional().catch(undefined)

const positiveIn = z.number().gt(0).optional().catch(undefined)

const text = z.string().catch("")

const massLimit = limitOf("max_dry_mass")

// The three fixed overall-size rows, merged with any saved answers.
export function sizeRowsOf(payload: JsonObject | undefined): JsonObject[] {
  const saved = tableOf(payload, "overallSize")

  return DIMENSIONS.map(({ dimension }, index) => ({
    ...saved[index],
    dimension,
  }))
}

export const machineDimensionsOf = (payload: JsonObject | undefined) => {
  const rows = sizeRowsOf(payload)

  return DIMENSIONS.map(({ dimension, zoneKey, word }, index) => {
    const row = rows[index] ?? {}
    const allowed = positiveIn.parse(row.allowed)
    const machine = positiveIn.parse(row.machine)
    const hasSetBy = picksOf(text.parse(row.setBy)).length > 0

    return {
      dimension,
      zoneKey,
      word,
      allowed,
      machine,
      isComplete: allowed !== undefined && machine !== undefined && hasSetBy,
      roomLeft:
        allowed !== undefined && machine !== undefined
          ? rounded(allowed - machine)
          : undefined,
    }
  })
}

// "30", "0", "10 mm over", or "-" while either number is missing.
export function roomLeftText(
  allowed: number | undefined,
  machine: number | undefined
): string {
  if (allowed === undefined || machine === undefined) {
    return NOTHING
  }

  const left = rounded(allowed - machine)

  return left < 0 ? `${numberText(-left)} mm over` : numberText(left)
}

export const isZoneLocked = (row: JsonObject) => row.status === LOCKED

// The sum of the zones' estimated dry masses (kg). Undefined when no zone holds a
// positive mass (or the screen has no zones yet), so later checks can tell empty from
// filled.
export function dryMassOf(
  payload: JsonObject | undefined
): number | undefined {
  const zones = tableOf(payload, "zones")

  const masses = zones.flatMap((row) => {
    const mass = positiveIn.parse(row.mass)

    return mass === undefined ? [] : [mass]
  })

  if (zones.length === 0 || masses.length === 0) {
    return undefined
  }

  return rounded(masses.reduce((sum, mass) => sum + mass, 0))
}

// Which zones exceed the machine's overall size in at least one dimension.
export function oversizedZonesOf(payload: JsonObject | undefined): string[] {
  const dims = machineDimensionsOf(payload)

  return tableOf(payload, "zones").flatMap((row) => {
    const isOver = dims.some(({ zoneKey, machine }) => {
      const zoneValue = positiveIn.parse(row[zoneKey])

      return (
        zoneValue !== undefined &&
        machine !== undefined &&
        rounded(zoneValue - machine) > 0
      )
    })

    return isOver ? [text.parse(row.id)] : []
  })
}

export function prelimLayoutValues(
  payload: JsonObject,
  { limits }: Pick<Around, "limits">
): JsonObject {
  const sizeRows = sizeRowsOf(payload)
  const zones = tableOf(payload, "zones")
  const lockedCount = zones.filter(isZoneLocked).length
  const totalMass = dryMassOf(payload) ?? 0
  const maxMass = limits.max_dry_mass

  return {
    overallSize: sizeRows.map((row) => ({
      ...row,
      roomLeft: roomLeftText(
        positiveIn.parse(row.allowed),
        positiveIn.parse(row.machine)
      ),
    })),
    zonesLocked: `${lockedCount} of ${zones.length}`,
    estimatedDryMass: withUnit(massLimit, totalMass),
    maximumDryMass: maxMass === null ? NOT_SET : withUnit(massLimit, maxMass),
    massLeft: leftText("max_dry_mass", totalMass, maxMass),
  }
}

export const moreThanMachine = (word: string) =>
  `This is more than the machine's ${word}.`

// What is wrong beyond the cells' own rules: numbers <= 0, and any zone larger than
// the machine in a dimension. Being over Largest Allowed or Maximum dry mass is not
// a wrong answer (only its check fails).
export function prelimLayoutProblems(payload: JsonObject): FieldError[] {
  const sizeRows = sizeRowsOf(payload)
  const dims = machineDimensionsOf(payload)

  const sizeErrors = sizeRows.flatMap((row, index) =>
    (["allowed", "machine"] as const).flatMap((column) => {
      const value = numberIn.parse(row[column])

      return value !== undefined && value <= 0
        ? [{ field: "overallSize", row: index, column, message: ABOVE_ZERO }]
        : []
    })
  )

  const zoneErrors = tableOf(payload, "zones").flatMap((row, index) => [
    ...(["length", "width", "height", "mass"] as const).flatMap((column) => {
      const value = numberIn.parse(row[column])

      return value !== undefined && value <= 0
        ? [{ field: "zones", row: index, column, message: ABOVE_ZERO }]
        : []
    }),
    ...dims.flatMap(({ zoneKey, word, machine }) => {
      const zoneValue = positiveIn.parse(row[zoneKey])

      return zoneValue !== undefined &&
        machine !== undefined &&
        rounded(zoneValue - machine) > 0
        ? [
            {
              field: "zones",
              row: index,
              column: zoneKey,
              message: moreThanMachine(word),
            },
          ]
        : []
    }),
  ])

  return [...sizeErrors, ...zoneErrors]
}
