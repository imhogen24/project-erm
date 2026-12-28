import { z } from "zod"

import type { JsonObject } from "../db/schema"

const liveTable = z.array(z.record(z.string(), z.json()))

// What a tool's live sums add over the saved answers: a field's value by its
// key, and a table's system cells row by row.
export function withLive(values: JsonObject, live: JsonObject | undefined) {
  if (!live) {
    return values
  }

  const merged: JsonObject = { ...values }

  for (const [key, value] of Object.entries(live)) {
    const sums = liveTable.safeParse(value)
    const saved = liveTable.safeParse(values[key])

    if (sums.success && saved.success && saved.data.length > 0) {
      merged[key] = saved.data.map((each, index) => ({
        ...each,
        ...sums.data[index],
      }))
    } else if (value !== "" && value !== null) {
      merged[key] = value
    }
  }

  return merged
}
