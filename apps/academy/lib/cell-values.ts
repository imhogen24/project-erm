import type { JsonValue } from "@imhogen/engine/db/schema"
import { z } from "zod"

// What a cell holds when it is a number, and when it is a text that is not empty.
export const numberOf = (value: JsonValue | undefined) =>
  z.number().safeParse(value).data

export const textOf = (value: JsonValue | undefined) =>
  z.string().trim().min(1).safeParse(value).data
