import type { JsonObject } from "@imhogen/engine/db/schema"

import { basisValue, parametersOf, settledText } from "@/lib/design-basis"
import {
  energyBalanceOf,
  seasonalCasesOf,
  seasonalMarginOf,
} from "@/lib/energy-balance"
import type { GateCheck, GateWork } from "@/lib/gate"
import {
  closureLimitOf,
  errorText,
  flowText,
  largestUnitErrorOf,
  plantBalance,
  streamsOf,
  unitBalances,
} from "@/lib/mass-balance"
import { limitOf, rounded, withUnit } from "@/lib/project-limits"
import { DESIGN_BASIS, ENERGY_BALANCE, MASS_BALANCE } from "@/lib/tool-id"
import {
  basisLocked,
  energyBalanceClosed,
  peakCarriesMargin,
} from "@/workbooks/03C/gate"
import { CLOSED, PRODUCT } from "@/workbooks/03C/mass-balance-tables"
import { FAILED, PASSED } from "@/workbooks/03C/meb-summary-tables"

// Worked-out executive summary and unit mass parity table for P3.4 MEB Summary &
// Parity, read live from P3.1, P3.2 and P3.3 (or from their kept copies in an earlier
// version).

const errorNumberFormat = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 3,
  maximumFractionDigits: 3,
})

const cleanZero = (value: number) => {
  const fixed = rounded(value)

  return fixed === 0 ? 0 : fixed
}

const errorNumberText = (value: number | null): string =>
  value === null ? "-" : errorNumberFormat.format(cleanZero(value))

const statusOf = (check: GateCheck, work: GateWork) =>
  check.run(work).problem === undefined ? PASSED : FAILED

export function mebSummaryValues(
  _payload: JsonObject,
  around: GateWork
): JsonObject {
  const { records, limits } = around
  const p31 = records[DESIGN_BASIS]
  const p32 = records[MASS_BALANCE]
  const p33 = records[ENERGY_BALANCE]

  const closureLimit = closureLimitOf(limits)
  const closureTarget = `At most ${withUnit(limitOf("balance_closure_limit"), closureLimit)}`
  const margin = seasonalMarginOf(limits)
  const marginTarget = `Nominal feed + ${withUnit(limitOf("seasonal_margin"), margin)}`

  const parameters = parametersOf(p31)
  const streams = streamsOf(p32, p31)
  const plant = plantBalance(streams, closureLimit)
  const units = unitBalances(streams, p31, closureLimit)
  const largestUnit = largestUnitErrorOf(units)
  const energy = energyBalanceOf(p33, p31, p32, closureLimit, streams)
  const seasonal = seasonalCasesOf(p33, p31, p32, limits, { streams, energy })

  const finishedProducts = streams.filter(
    (stream) => stream.isFinished && stream.role === PRODUCT
  )

  const productOutput =
    finishedProducts.length > 0
      ? cleanZero(finishedProducts.reduce((acc, s) => acc + s.total, 0))
      : null

  const productWater =
    finishedProducts.length > 0
      ? cleanZero(finishedProducts.reduce((acc, s) => acc + s.water, 0))
      : null

  const productMoistureWb =
    productOutput !== null && productOutput > 0 && productWater !== null
      ? cleanZero((productWater / productOutput) * 100)
      : null

  const pdb03 = basisValue(p31, "PDB-03")

  const productPasses =
    productOutput !== null &&
    productMoistureWb !== null &&
    pdb03 !== undefined &&
    productMoistureWb <= rounded(pdb03)

  const allUnitsClosed =
    units.length > 0 && units.every((unit) => unit.gate === CLOSED)

  const summary = [
    {
      value: settledText(parameters),
      target: "All locked",
      status: statusOf(basisLocked, around),
    },
    {
      value: errorNumberText(plant.largestError),
      target: closureTarget,
      status: plant.isClosed ? PASSED : FAILED,
    },
    {
      value: errorNumberText(largestUnit),
      target: closureTarget,
      status: allUnitsClosed && largestUnit !== null ? PASSED : FAILED,
    },
    {
      value: errorNumberText(energy.plant.error),
      target: closureTarget,
      status:
        energy.plant.error !== null &&
        statusOf(energyBalanceClosed, around) === PASSED
          ? PASSED
          : FAILED,
    },
    {
      value:
        seasonal.peak.rawFeed === null ? "-" : flowText(seasonal.peak.rawFeed),
      target: marginTarget,
      status:
        seasonal.peak.rawFeed !== null &&
        statusOf(peakCarriesMargin, around) === PASSED
          ? PASSED
          : FAILED,
    },
    {
      value: productOutput === null ? "-" : flowText(productOutput),
      target:
        pdb03 === undefined ? "-" : `At most ${flowText(pdb03)}% moisture`,
      status: productPasses ? PASSED : FAILED,
    },
  ]

  const unitParity = units.map((unit) => {
    const noStreams =
      unit.inputStreams.length === 0 && unit.outputStreams.length === 0

    return {
      unitOperation: unit.unitOperation,
      massIn: noStreams ? "-" : flowText(unit.massIn),
      massOut: noStreams ? "-" : flowText(unit.massOut),
      error: noStreams ? "-" : errorText(unit.total.error),
    }
  })

  return {
    mebSummary: summary,
    unitParity,
  }
}
