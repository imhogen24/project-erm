import type { JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  QUICK_WIN_LOSS,
  SECONDARY_CONSTRAINT,
} from "@/workbooks/03B/toc-columns"

import { sampleBasis, sampleTaktAndToc } from "./sample-capacity"
import { sampleDesignBasis } from "./seed-design-basis"
import { sampleEnergyBalance } from "./seed-energy-balance"
import { sampleSimulation } from "./seed-factory-layout"
import { sampleMassBalance } from "./seed-mass-balance"
import { sampleSequence } from "./seed-process"

// The usual answers of the process workbooks with the mistakes the AI helper points out,
// for the sample of RDP-492 and the browser tests.

// The answers with other cells in one row of a table, by its place from 1 on, as in its ID.
const withRow = (
  values: JsonObject,
  table: string,
  place: number,
  cells: JsonObject
): JsonObject => ({
  ...values,
  [table]: tableOf(values, table).map((row, index) =>
    index === place - 1 ? { ...row, ...cells } : row
  ),
})

export const hiddenWaits = withRow(
  withRow(sampleSequence, "steps", 4, { wait: 0 }),
  "steps",
  8,
  { valueClass: "VA" }
)

// Its cycle stays 21 min.
export const doubtfulBasis = withRow(sampleBasis, "stations", 2, {
  setup: 0,
  downtime: 7,
})

export const doubtfulToc = withRow(
  withRow(sampleTaktAndToc, "findings", 2, {
    station: "WS-02",
    classification: QUICK_WIN_LOSS,
  }),
  "findings",
  3,
  { classification: SECONDARY_CONSTRAINT }
)

export const gapBasis = withRow(sampleDesignBasis, "unitOperations", 4, {
  buffer: "None, the cake falls straight into the dryer feed",
})

export const gapStreams = withRow(
  withRow(sampleMassBalance, "streams", 11, { water: 566 }),
  "streams",
  7,
  { notes: "13.6% moisture on dry basis" }
)

export const gapEnergy = withRow(
  withRow(sampleEnergyBalance, "energyBalances", 3, {
    usefulDuty: 15,
    loss: 0,
  }),
  "energyBalances",
  5,
  { thermalIn: 142 }
)

export const roughSimulation = withRow(
  withRow(sampleSimulation, "calibration", 3, { simulated: 4.8 }),
  "calibration",
  4,
  { source: "A guess by the shift leader" }
)
