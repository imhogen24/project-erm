import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { tableOf } from "@/lib/gate"

const text = z.string().catch("")

// A text of the form or of a row, or "" for anything else.
export const textIn = (values: JsonObject, key: string) =>
  text.parse(values[key])

// What an empty row holds without anyone typing: its ID, and the status or the sign-off a
// new row starts on.
const untyped = (key: string, value: JsonObject[string] | undefined) =>
  key === "id" ||
  value === undefined ||
  value === null ||
  text.catch("typed").parse(value).trim() === "" ||
  (key === "status" && value === "Open") ||
  (key === "signOff" && value === "Pending")

// The rows of a table with their place in it, without those nobody typed in.
export const typedRows = (values: JsonObject, table: string) =>
  tableOf(values, table).flatMap((row, index) =>
    Object.entries(row).every(([key, value]) => untyped(key, value))
      ? []
      : [{ row, index }]
  )
