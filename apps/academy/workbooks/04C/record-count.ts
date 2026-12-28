import type { JsonValue } from "@imhogen/engine/db/schema"
import { z } from "zod"

// A number of records that a person types on the screens of 04C.

export const NOT_A_COUNT = "Enter a whole number of 0 or more."

const count = z.int().min(0)

const typed = z.number()

// Undefined while it is missing or wrong.
export const countIn = (value: JsonValue | undefined): number | undefined =>
  count.safeParse(value).data

// A number that is no count. An empty cell is missing, which is not the same.
export const wrongCount = (value: JsonValue | undefined): boolean =>
  typed.safeParse(value).success && countIn(value) === undefined
