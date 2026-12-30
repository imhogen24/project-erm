import { expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import {
  streamsOf,
  unitBalances,
  type CheckedStream,
  type UnitBalance,
} from "@/lib/mass-balance"
import { sameGapsOf } from "@/lib/same-gap"
import { DESIGN_BASIS, MASS_BALANCE } from "@/lib/tool-id"
import { sampleDesignBasis } from "@/scripts/db/seed-design-basis"
import { sampleMassBalance } from "@/scripts/db/seed-mass-balance"
import { savedAs, withCells } from "@/server/ai-check/testing-rules"
import { INTERNAL, UNBALANCED } from "@/workbooks/03C/mass-balance-tables"

const basis = savedAs(DESIGN_BASIS, sampleDesignBasis)

const sheet = savedAs(MASS_BALANCE, sampleMassBalance)

function found(...changes: [id: string, cells: JsonObject][]) {
  const streams = streamsOf(
    changes.reduce(
      (values, [id, cells]) => withCells(values, "streams", id, cells),
      sheet
    ),
    basis
  )

  return sameGapsOf(streams, unitBalances(streams, basis, 0.5))
}

const s11 = { streamId: "S-11", fromUnit: "UOP-02", toUnit: "UOP-03" }

it("names S-11 when both units miss its water, and nothing in the sheet", () => {
  expect(found(["S-11", { water: 566 }])).toEqual([
    { ...s11, gaps: [{ part: "water", missing: 20 }] },
  ])
  expect(found()).toEqual([])
})

it("names none when only one of the two units does not close", () => {
  expect(found(["S-04", { water: 122 }])).toEqual([])
})

it("names it when both have too much, and with both materials", () => {
  expect(found(["S-11", { water: 606, drySolids: 254 }])).toEqual([
    {
      ...s11,
      gaps: [
        { part: "water", missing: -20 },
        { part: "drySolids", missing: 10 },
      ],
    },
  ])
})

it("compares the two gaps with one decimal", () => {
  // UOP-03 then misses 20.04, and 20.06.
  expect(
    found(["S-11", { water: 566 }], ["S-09", { water: 586.04 }])
  ).toHaveLength(1)
  expect(
    found(["S-11", { water: 566 }], ["S-09", { water: 586.06 }])
  ).toEqual([])
})

it("rounds the same gap the same way on both sides", () => {
  // Both miss 24.65: 24.649999999999977 at the one and 24.65 at the other.
  const unit = (unitId: string, inFlow: number, outFlow: number) =>
    // SAFETY: the rule reads only these of a unit.
    ({
      unitId,
      gate: UNBALANCED,
      water: { inFlow, outFlow },
      drySolids: { inFlow: 0, outFlow: 0 },
    }) as UnitBalance

  // SAFETY: the rule reads only these of a stream.
  const stream = {
    id: "S-11",
    boundary: INTERNAL,
    fromUnit: "UOP-02",
    toUnit: "UOP-03",
    isFinished: true,
  } as CheckedStream

  expect(
    sameGapsOf(
      [stream],
      [unit("UOP-02", 546.35, 521.7), unit("UOP-03", 11.06, 35.71)]
    )
  ).toMatchObject([{ streamId: "S-11", gaps: [{ part: "water" }] }])
})

it("names none when one has too little and the other too much", () => {
  // Both units give out 20 less than they take.
  expect(
    found(["S-11", { water: 566 }], ["S-09", { water: 546 }])
  ).toEqual([])
})
