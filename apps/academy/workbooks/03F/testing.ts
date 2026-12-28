import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf } from "@/lib/gate"
import {
  sampleLayoutTradeOff,
  sampleSpaceSlp,
} from "@/scripts/db/seed-factory-layout"

// The sample of 03F for the tests of its pure functions, with the IDs a save gives.

export const withIds = (
  payload: JsonObject,
  prefixes: Readonly<Record<string, string>>
): JsonObject => ({
  ...payload,
  ...Object.fromEntries(
    Object.entries(prefixes).map(([table, prefix]) => [
      table,
      tableOf(payload, table).map((row, index) => ({
        ...row,
        id: `${prefix}-${String(index + 1).padStart(2, "0")}`,
      })),
    ])
  ),
})

export const space = withIds(sampleSpaceSlp, { zones: "ZN", pairs: "SLP" })

export const layouts = withIds(sampleLayoutTradeOff, {
  moves: "MOV",
  criteria: "CRT",
})

// The payload with the cells of one row changed, by its place.
export const withRow = (
  payload: JsonObject,
  table: string,
  place: number,
  cells: JsonObject
): JsonObject => ({
  ...payload,
  [table]: tableOf(payload, table).map((row, index) =>
    index === place ? { ...row, ...cells } : row
  ),
})

export const withoutRow = (
  payload: JsonObject,
  table: string,
  place: number
): JsonObject => ({
  ...payload,
  [table]: tableOf(payload, table).filter((_, index) => index !== place),
})

export const withAdded = (
  payload: JsonObject,
  table: string,
  row: JsonObject
): JsonObject => ({ ...payload, [table]: [...tableOf(payload, table), row] })
