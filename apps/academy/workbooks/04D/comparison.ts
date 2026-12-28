import type { JsonObject } from "@imhogen/engine/db/schema"
import { gridNumber, itemGridOf } from "@imhogen/engine/fields/item-grid"
import { z } from "zod"

import { tableOf, type GateWork } from "@/lib/gate"
import {
  rankOptions,
  type Comparison,
  type Criterion,
  type Direction,
  type Ranking,
} from "@/lib/option-ranking"
import { CRITERIA_AND_WEIGHTS, TECH_REGISTRY } from "@/lib/tool-id"

import { YES } from "../settled-tables"
import { alternatives, criteria, HIGHER, LOWER } from "./tables"

// What P4.1 and P4.2 hold, as lib/option-ranking.ts compares it. P4.3, P4.4, the checks
// and later phases all read it here.

const written = z.string().catch("")

const weightOf = z.number().min(0).max(100).optional().catch(undefined)

const directions = new Map<string, Direction>([
  [HIGHER, "higher"],
  [LOWER, "lower"],
])

const textIn = (row: JsonObject, key: string) => written.parse(row[key]).trim()

// The rows of a table that have their ID.
const rowsWithId = (payload: JsonObject | undefined, table: string) =>
  tableOf(payload, table).flatMap((row) => {
    const id = textIn(row, "id")

    return id === "" ? [] : [{ id, row }]
  })

export function comparisonIn(records: GateWork["records"]): Comparison {
  const registry = records[TECH_REGISTRY]
  const { cells } = itemGridOf(registry?.rawData)

  const compared = rowsWithId(
    records[CRITERIA_AND_WEIGHTS],
    criteria.field.key
  ).map(({ id, row }): Criterion => ({
    id,
    direction: directions.get(textIn(row, "direction")),
    weight: weightOf.parse(row.weight),
  }))

  return {
    criteria: compared,
    options: rowsWithId(registry, alternatives.field.key).map(
      ({ id, row }) => ({
        id,
        name: textIn(row, "shortName"),
        isIncluded: row.included === YES,
        values: Object.fromEntries(
          compared.map((criterion) => [
            criterion.id,
            gridNumber(cells[id]?.[criterion.id]?.value),
          ])
        ),
      })
    ),
  }
}

// The base case: the options with the weights as they are on P4.1.
export const rankingIn = (records: GateWork["records"]): Ranking =>
  rankOptions(comparisonIn(records))
