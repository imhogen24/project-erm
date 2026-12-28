import {
  drySolidsText,
  parametersOf,
  settledText,
  unitCounts,
  unitOperationsOf,
  type CheckedRow,
} from "@/lib/design-basis"
import {
  energyBalanceOf,
  oneDecimalText,
  seasonalCasesOf,
  seasonalMarginOf,
} from "@/lib/energy-balance"
import { allProblems, type Gate, type GateCheck } from "@/lib/gate"
import {
  basisMatch,
  closureLimitOf,
  errorText,
  failureDetail,
  flowText,
  largestUnitErrorOf,
  moistureText,
  plantBalance,
  streamsOf,
  unitBalances,
  type UnitBalance,
} from "@/lib/mass-balance"
import { MOST_NAMED, namedProblem } from "@/lib/named-problem"
import { limitOf, rounded, withUnit } from "@/lib/project-limits"
import { DESIGN_BASIS, ENERGY_BALANCE, MASS_BALANCE } from "@/lib/tool-id"

import {
  CLOSED,
  LEAST_STREAMS,
  NO_STREAM_IN,
  NO_STREAM_OUT,
} from "./mass-balance-tables"
import { LEAST_UNITS } from "../unit-operations"

const without = (
  rows: readonly CheckedRow[],
  asked: "isComplete" | "isSettled"
) => rows.flatMap((row) => (row[asked] ? [] : [row.id]))

export const basisLocked: GateCheck = {
  id: "CHK-01",
  check: "Design basis locked",
  screen: DESIGN_BASIS,
  limits: [],
  needed: () => "Every parameter complete and Locked",
  run: ({ records }) => {
    const payload = records[DESIGN_BASIS]
    const parameters = parametersOf(payload)

    return {
      found: `${settledText(parameters)} locked, dry solids in ${drySolidsText(payload)}`,
      ...allProblems(
        namedProblem("Not locked", without(parameters, "isSettled")),
        namedProblem("Not complete", without(parameters, "isComplete"))
      ),
    }
  },
}

export const unitsOnDiagram: GateCheck = {
  id: "CHK-02",
  check: "Unit operations on the flow diagram",
  screen: DESIGN_BASIS,
  limits: [],
  needed: () =>
    `At least ${LEAST_UNITS} unit operations, each complete and tagged`,
  run: ({ records }) => {
    const units = unitOperationsOf(records[DESIGN_BASIS])

    return {
      found: `${settledText(units)} tagged, ${unitCounts(units).custom} custom`,
      ...allProblems(
        namedProblem("Not on the diagram", without(units, "isSettled")),
        namedProblem("Not complete", without(units, "isComplete")),
        units.length < LEAST_UNITS
          ? {
              problem: `Only ${units.length} of ${LEAST_UNITS} unit operations.`,
            }
          : {}
      ),
    }
  },
}

function unitProblem(unit: UnitBalance): string | undefined {
  if (unit.gate === CLOSED) {
    return undefined
  }

  if (unit.gate === NO_STREAM_IN) {
    return `${unit.unitId} has no stream in.`
  }

  if (unit.gate === NO_STREAM_OUT) {
    return `${unit.unitId} has no stream out.`
  }

  return unit.worstFailure
    ? `${unit.unitId} does not balance: ${failureDetail(unit.worstFailure)}.`
    : `${unit.unitId} does not balance.`
}

function cappedProblems(messages: readonly string[]) {
  if (messages.length === 0) {
    return {}
  }

  if (messages.length <= MOST_NAMED) {
    return { problem: messages.join(" ") }
  }

  const shown = messages.slice(0, MOST_NAMED)
  const last = shown.at(-1)!.replace(/\.$/, "")
  const more = messages.length - MOST_NAMED

  return {
    problem: [...shown.slice(0, -1), `${last}, and ${more} more.`].join(" "),
  }
}

export const massBalanceClosed: GateCheck = {
  id: "CHK-03",
  check: "Mass balance closed",
  screen: MASS_BALANCE,
  alsoScreens: [DESIGN_BASIS],
  limits: ["balance_closure_limit"],
  needed: (limits) =>
    `At least ${LEAST_STREAMS} complete streams, plant and every unit within ${withUnit(limitOf("balance_closure_limit"), closureLimitOf(limits))}`,
  run: ({ records, limits }) => {
    const p31 = records[DESIGN_BASIS]
    const p32 = records[MASS_BALANCE]
    const limit = closureLimitOf(limits)

    const streams = streamsOf(p32, p31)
    const plant = plantBalance(streams, limit)
    const units = unitBalances(streams, p31, limit)

    const closedUnits = units.filter((unit) => unit.gate === CLOSED).length
    const largestUnit = largestUnitErrorOf(units)
    const unitHasUnbounded = units.some((unit) => unit.maxError === null)
    const plantHasUnbounded = plant.hasStreams && plant.largestError === null

    const finite = [
      ...(largestUnit === null ? [] : [largestUnit]),
      ...(plant.largestError === null ? [] : [plant.largestError]),
    ]

    const largest =
      unitHasUnbounded || plantHasUnbounded || finite.length === 0
        ? null
        : Math.max(...finite)

    const incomplete = streams.flatMap((stream, index) =>
      stream.isFinished ? [] : [stream.id || `row ${index + 1}`]
    )

    const plantProblem = !plant.hasStreams
      ? { problem: "No stream enters or leaves the plant." }
      : plant.worstFailure
        ? {
            problem: `The plant does not balance: ${failureDetail(plant.worstFailure)}.`,
          }
        : {}

    const unitProblems = units.flatMap((unit) => unitProblem(unit) ?? [])

    return {
      found: `${closedUnits} of ${units.length} units closed, largest error ${errorText(largest)}`,
      ...allProblems(
        namedProblem("Not complete", incomplete),
        plantProblem,
        cappedProblems(unitProblems),
        streams.length < LEAST_STREAMS
          ? { problem: `Only ${streams.length} of ${LEAST_STREAMS} streams.` }
          : {}
      ),
    }
  },
}

export const streamsMatchBasis: GateCheck = {
  id: "CHK-04",
  check: "Streams match the design basis",
  screen: MASS_BALANCE,
  alsoScreens: [DESIGN_BASIS],
  limits: ["balance_closure_limit"],
  needed: (limits) =>
    `Raw material within ${withUnit(limitOf("balance_closure_limit"), closureLimitOf(limits))} of PDB-01 and dry solids in; product moisture at most PDB-03`,
  run: ({ records, limits }) => {
    const p31 = records[DESIGN_BASIS]
    const p32 = records[MASS_BALANCE]
    const limit = closureLimitOf(limits)
    const streams = streamsOf(p32, p31)
    const match = basisMatch(streams, p31, limit)

    const inText =
      match.rawTotal === null
        ? "no complete raw material stream"
        : `${flowText(match.rawTotal)} kg/hr in`

    const productText =
      match.productMoistureWb === null
        ? "no complete product stream"
        : `product at ${moistureText(match.productMoistureWb)} moisture`

    return {
      found: `${inText}, ${productText}`,
      ...(match.problems.length > 0 && { problem: match.problems.join(" ") }),
    }
  },
}

export const energyBalanceClosed: GateCheck = {
  id: "CHK-05",
  check: "Energy balance closed",
  screen: ENERGY_BALANCE,
  alsoScreens: [DESIGN_BASIS],
  limits: ["balance_closure_limit"],
  needed: (limits) =>
    `Every unit and the plant within ${withUnit(limitOf("balance_closure_limit"), closureLimitOf(limits))}`,
  run: ({ records, limits }) => {
    const p31 = records[DESIGN_BASIS]
    const p32 = records[MASS_BALANCE]
    const p33 = records[ENERGY_BALANCE]
    const limit = closureLimitOf(limits)
    const { units, plant } = energyBalanceOf(p33, p31, p32, limit)

    const incomplete = units.flatMap((unit) =>
      unit.isComplete ? [] : [unit.unitId]
    )

    const unbalancedUnits = units.flatMap((unit) => {
      if (!unit.isComplete || unit.isClosed) {
        return []
      }

      return [
        unit.closureError === null
          ? `${unit.unitId} does not balance: energy out with no energy in.`
          : `${unit.unitId} does not balance: ${errorText(unit.closureError)} off.`,
      ]
    })

    const plantProblem =
      plant.hasComplete && !plant.isClosed
        ? {
            problem:
              plant.error === null
                ? "The plant does not balance: energy out with no energy in."
                : `The plant does not balance: ${errorText(plant.error)} off.`,
          }
        : {}

    return {
      found: `${plant.closedUnits} of ${plant.totalUnits} units closed, plant error ${errorText(plant.error)}`,
      ...allProblems(
        units.length === 0 ? { problem: "No unit operations on P3.1." } : {},
        namedProblem("Not complete", incomplete),
        cappedProblems(unbalancedUnits),
        plantProblem
      ),
    }
  },
}

export const heatCoversEvaporationAndLosses: GateCheck = {
  id: "CHK-06",
  check: "Heat covers evaporation and losses",
  screen: ENERGY_BALANCE,
  alsoScreens: [DESIGN_BASIS, MASS_BALANCE],
  limits: [],
  needed: () =>
    "Useful duty covers water evaporation; losses cover the heat loss factor",
  run: ({ records, limits }) => {
    const p31 = records[DESIGN_BASIS]
    const p32 = records[MASS_BALANCE]
    const p33 = records[ENERGY_BALANCE]

    const { units, heatLossFactor, hasUnfinishedEvap } = energyBalanceOf(
      p33,
      p31,
      p32,
      closureLimitOf(limits)
    )

    const incomplete: string[] = []
    const evapProblems: string[] = []
    const lossProblems: string[] = []
    let needsLossFactor = false

    for (const unit of units) {
      const hasEvap = unit.evapWater > 0
      const hasHeat = unit.thermalIn !== null && unit.thermalIn > 0

      if (hasHeat) {
        needsLossFactor = true
      }

      if ((hasEvap || hasHeat) && !unit.isComplete) {
        incomplete.push(unit.unitId)
        continue
      }

      if (hasEvap && rounded(unit.usefulDuty!) < unit.minEvapHeat) {
        evapProblems.push(
          `${unit.unitId} needs at least ${oneDecimalText(unit.minEvapHeat)} kW to evaporate its water, and has ${flowText(unit.usefulDuty!)}.`
        )
      }

      if (hasHeat && heatLossFactor !== undefined) {
        const minLoss = rounded((heatLossFactor / 100) * unit.thermalIn!)

        if (rounded(unit.loss!) < minLoss) {
          lossProblems.push(
            `${unit.unitId} loses ${flowText(unit.loss!)} kW. With the heat loss factor of ${flowText(heatLossFactor)}% it is at least ${flowText(minLoss)} kW.`
          )
        }
      }
    }

    const evapUnits = units.filter((unit) => unit.evapWater > 0)
    let found: string

    if (evapUnits.length === 0) {
      found = hasUnfinishedEvap ? "-" : "No evaporated water"
    } else {
      const totalEvapHeat = rounded(
        evapUnits.reduce((acc, unit) => acc + unit.minEvapHeat, 0)
      )

      const allUsefulPresent = evapUnits.every(
        (unit) => unit.usefulDuty !== null
      )

      if (allUsefulPresent) {
        const totalUseful = rounded(
          evapUnits.reduce((acc, unit) => acc + unit.usefulDuty!, 0)
        )

        found = `${flowText(totalUseful)} kW for ${oneDecimalText(totalEvapHeat)} kW of evaporation`
      } else {
        found = `- for ${oneDecimalText(totalEvapHeat)} kW of evaporation`
      }
    }

    return {
      found,
      ...allProblems(
        hasUnfinishedEvap
          ? { problem: "The evaporated water streams are not complete." }
          : {},
        namedProblem("Not complete", incomplete),
        cappedProblems(evapProblems),
        cappedProblems(lossProblems),
        needsLossFactor && heatLossFactor === undefined
          ? { problem: "The heat loss factor is not filled in." }
          : {}
      ),
    }
  },
}

export const peakCarriesMargin: GateCheck = {
  id: "CHK-07",
  check: "Peak case carries the seasonal margin",
  screen: ENERGY_BALANCE,
  alsoScreens: [MASS_BALANCE],
  limits: ["seasonal_margin"],
  needed: (limits) =>
    `Seasonal values complete; peak factors at least ${flowText(rounded(1 + seasonalMarginOf(limits) / 100))}`,
  run: ({ records, limits }) => {
    const p31 = records[DESIGN_BASIS]
    const p32 = records[MASS_BALANCE]
    const p33 = records[ENERGY_BALANCE]
    const seasonal = seasonalCasesOf(p33, p31, p32, limits)
    const { peakFeedFactor, factors, nominal } = seasonal

    const checks: [string, number | null, number | null][] = [
      ["evaporation", factors.peak.evapFactor, nominal.evapLoad],
      ["thermal", factors.peak.thermalFactor, nominal.thermalDuty],
      ["electrical", factors.peak.electricalFactor, nominal.elecLoad],
    ]

    const factorProblems = checks.flatMap(([label, factor, base]) =>
      factor !== null && base !== 0 && rounded(factor) < peakFeedFactor
        ? [
            `The ${label} factor of the peak case is ${flowText(factor)}, below ${flowText(peakFeedFactor)}.`,
          ]
        : []
    )

    return {
      found:
        seasonal.peak.rawFeed === null
          ? "No peak feed"
          : `Peak feed ${flowText(seasonal.peak.rawFeed)} kg/hr`,
      ...allProblems(
        !seasonal.isComplete
          ? { problem: "The seasonal values are not complete." }
          : {},
        nominal.rawFeed === null
          ? {
              problem: seasonal.hasUnfinishedRaw
                ? "The raw material streams are not complete."
                : "No raw material stream on P3.2.",
            }
          : {},
        cappedProblems(factorProblems)
      ),
    }
  },
}

// The gate PG-3 at the end of P3, from the tab PG-3 Gate Sign-Off of 03C.
export const gate: Gate = {
  checks: [
    basisLocked,
    unitsOnDiagram,
    massBalanceClosed,
    streamsMatchBasis,
    energyBalanceClosed,
    heatCoversEvaporationAndLosses,
    peakCarriesMargin,
  ],
  releases: [
    {
      id: "REL-01",
      deliverable: "P3.1 Process Design Basis & BFD/PFD Flowsheet",
      owner: "DE",
    },
    {
      id: "REL-02",
      deliverable: "P3.2 Stream-by-Stream Mass Balance",
      owner: "DE",
    },
    {
      id: "REL-03",
      deliverable: "P3.3 Energy Balance & Seasonal Sensitivity",
      owner: "AN",
    },
    {
      id: "REL-04",
      deliverable: "P3.4 Consolidated MEB Technical Report",
      owner: "PL",
    },
  ],
  signsFor: {
    PL: "Release list and calendar",
    DE: "Design basis, BFD/PFD and stream table",
    AN: "Wet/dry basis, energy and seasonal margin",
  },
}
