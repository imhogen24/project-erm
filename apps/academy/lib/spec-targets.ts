import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"
import { rounded } from "@/lib/project-limits"
import {
  AT_LEAST,
  AT_MOST,
  BETWEEN,
  comparisons,
  EXACTLY,
  IS,
} from "@/lib/spec-lists"

// What a specification asks for, in words, and whether a measured number reaches it.
// How a target is stored is in docs/ACADEMY_STUDIOS/_.md.

// What the second number of Between says when it is not above the first.
export const MORE_THAN_FIRST = "This must be more than the first number."

const number = z.number().optional().catch(undefined)

const words = z.string().optional().catch(undefined)

const targets = z.object({
  comparison: z.enum(comparisons).optional().catch(undefined),
  target: number,
  upTo: number,
  targetText: words,
})

export type Target = z.output<typeof targets>

// The target of a row of the Master Design Spec.
export const targetIn = (row: JsonObject): Target => targets.parse(row)

const NO_TARGET = "-"

// "At least 150", "Between 40 and 120", or the words alone of a target that is no
// number, and "-" for one that is not filled in. With a unit, "At least 150 kg/hr".
export function targetText(
  { comparison, target, upTo, targetText: inWords }: Target,
  unit = ""
): string {
  if (comparison === IS) {
    return inWords?.trim() || NO_TARGET
  }

  if (
    comparison === undefined ||
    target === undefined ||
    (comparison === BETWEEN && upTo === undefined)
  ) {
    return NO_TARGET
  }

  return inUnit(
    comparison === BETWEEN
      ? `${BETWEEN} ${target} and ${upTo}`
      : `${comparison} ${target}`,
    unit
  )
}

// "4 drops/min".
export const inUnit = (text: string | number, unit: string) =>
  [text, unit.trim() === NO_TARGET ? "" : unit.trim()].join(" ").trimEnd()

// Whether a measured number reaches the target, which counts as reached on its limits.
// Undefined for a target in words, which a person judges, and for one not filled in.
export function meetsTarget(
  { comparison, target, upTo }: Target,
  measured: number
): boolean | undefined {
  if (target === undefined) {
    return undefined
  }

  const is = rounded(measured)
  const from = rounded(target)

  switch (comparison) {
    case AT_LEAST:
      return is >= from
    case AT_MOST:
      return is <= from
    case EXACTLY:
      return is === from
    case BETWEEN:
      return upTo === undefined ? undefined : is >= from && is <= rounded(upTo)
    default:
      return undefined
  }
}

// The rows of a table of targets whose second number of Between is not above the first.
// A cell that is still empty is the required cell's to report.
export const upperProblems = (
  payload: JsonObject,
  field: string
): FieldError[] =>
  tableOf(payload, field).flatMap((row, index) => {
    const { comparison, target, upTo } = targetIn(row)

    return comparison === BETWEEN &&
      target !== undefined &&
      upTo !== undefined &&
      upTo <= target
      ? [
          {
            field,
            row: index,
            column: "upTo",
            message: "The upper value must be above the target value.",
          },
        ]
      : []
  })
