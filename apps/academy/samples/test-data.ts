import type { JsonObject } from "@imhogen/engine/db/schema"
import { itemGridOf } from "@imhogen/engine/fields/item-grid"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"

import { tableOf, type GateWork } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { startingLimits } from "@/lib/project-limits"
import {
  DOE_PLAN,
  INSTRUMENT_LOG,
  PRE_TEST,
  RAW_TEST_DATA,
} from "@/lib/tool-id"
import {
  sampleDoePlanSaved,
  samplePreTest,
  sampleTestData,
} from "@/scripts/db/seed-experiments"
import { sampleInstruments } from "@/scripts/db/seed-investigation"

import { REGISTER } from "@/workbooks/04F/pre-test-tables"

// The sample answers of P6.2 and P6.3 as a save keeps them, for the tests of both.

const registered = withGivenIds(INSTRUMENT_LOG, undefined, sampleInstruments)

export const register = { [REGISTER]: registered.instruments! }

export const PRE: JsonObject = {
  ...withGivenIds(PRE_TEST, undefined, samplePreTest),
  ...register,
}

export const DATA: JsonObject = { ...sampleTestData, ...register }

export const withRow = (
  payload: JsonObject,
  table: string,
  id: string,
  cells: JsonObject
): JsonObject => ({
  ...payload,
  [table]: tableOf(payload, table).map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

export const withoutRow = (
  payload: JsonObject,
  table: string,
  id: string
): JsonObject => ({
  ...payload,
  [table]: tableOf(payload, table).filter((row) => row.id !== id),
})

// Another number of a run in a grid, or none.
export function withNumber(
  payload: JsonObject,
  field: string,
  item: string,
  run: string,
  value?: number
): JsonObject {
  const grid = itemGridOf(payload[field])

  return {
    ...payload,
    [field]: {
      ...grid,
      cells: {
        ...grid.cells,
        [item]: {
          ...grid.cells[item],
          [run]: value === undefined ? {} : { value },
        },
      },
    },
  }
}

// The three screens as the server reads them, with an approved plan.
export const work = ({
  pre = PRE,
  data = DATA,
  plan = sampleDoePlanSaved,
  ...rest
}: Partial<GateWork> & {
  pre?: JsonObject
  data?: JsonObject
  plan?: JsonObject
} = {}): Around => ({
  limits: startingLimits,
  testPlan: "approved",
  records: { [DOE_PLAN]: plan, [PRE_TEST]: pre, [RAW_TEST_DATA]: data },
  ...rest,
})

export const without = (payload: JsonObject, key: string): JsonObject =>
  Object.fromEntries(Object.entries(payload).filter(([each]) => each !== key))
