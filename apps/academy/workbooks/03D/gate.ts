import {
  completeText,
  coveredText,
  customMachinesOf,
  datasheetsOf,
  installedPowerOf,
  machineCounts,
  machinesOf,
  powerText,
  uncoveredUnits,
  unitIdsOf,
  unitsWithoutDatasheet,
  withoutDatasheet,
} from "@/lib/equipment"
import { allProblems, type Gate, type GateCheck } from "@/lib/gate"
import { flowText } from "@/lib/mass-balance"
import { namedProblem } from "@/lib/named-problem"
import {
  ENERGY_BALANCE,
  EQUIPMENT_DATASHEETS,
  EQUIPMENT_SCHEDULE,
  MASS_BALANCE,
  SITE_UTILITY_BALANCE,
  UTILITY_INFRA_CIVIL,
} from "@/lib/tool-id"
import { neededWithin, withinLimit } from "@/lib/total-within"
import {
  checkAmount,
  civilRowsOf,
  infraRowsOf,
  POWER_SUPPLY_NOT_SET,
  powerFactorProblem,
  utilityBalanceOf,
  WATER_SUPPLY_NOT_SET,
} from "@/lib/utility-balance"

import { LEAST_DATASHEETS, LEAST_MACHINES } from "./equipment"
import {
  GENERATOR,
  LEAST_CIVIL,
  LEAST_INFRA,
  LEAST_OTHER_CONSUMERS,
} from "./utilities"

type Row = { id: string; isComplete: boolean }

const incomplete = (rows: readonly Row[]) =>
  rows.flatMap(({ id, isComplete }, index) =>
    isComplete ? [] : [id || `row ${index + 1}`]
  )

const tooFew = (rows: readonly Row[], least: number, what: string) =>
  rows.length < least
    ? { problem: `Only ${rows.length} of ${least} ${what}.` }
    : {}

export const scheduleComplete: GateCheck = {
  id: "CHK-01",
  check: "Equipment schedule complete",
  screen: EQUIPMENT_SCHEDULE,
  limits: [],
  needed: () => `At least ${LEAST_MACHINES} machines, each complete`,
  run: ({ records }) => {
    const machines = machinesOf(records[EQUIPMENT_SCHEDULE])
    const counts = machineCounts(machines)

    return {
      found: `${counts.machines} machines, ${counts.bought} bought, ${counts.custom} custom, ${powerText(installedPowerOf(machines))} installed`,
      ...allProblems(
        tooFew(machines, LEAST_MACHINES, "machines"),
        namedProblem("Not complete", incomplete(machines))
      ),
    }
  },
}

export const unitsHaveMachines: GateCheck = {
  id: "CHK-02",
  check: "Every unit operation has a machine",
  screen: EQUIPMENT_SCHEDULE,
  limits: [],
  needed: () => "At least one machine for each unit operation",
  run: ({ records }) => {
    const payload = records[EQUIPMENT_SCHEDULE]
    const units = unitIdsOf(payload)
    const missing = uncoveredUnits(units, machinesOf(payload))

    return {
      found: coveredText(units, missing),
      ...(units.length === 0
        ? { problem: "No unit operations to cover." }
        : namedProblem("No machine for", missing)),
    }
  },
}

export const datasheetsComplete: GateCheck = {
  id: "CHK-03",
  check: "Datasheets complete",
  screen: EQUIPMENT_DATASHEETS,
  alsoScreens: [EQUIPMENT_SCHEDULE],
  limits: [],
  needed: () =>
    `At least ${LEAST_DATASHEETS}, each complete, one for every custom machine and for a machine of every unit operation`,
  run: ({ records }) => {
    const schedule = records[EQUIPMENT_SCHEDULE]
    const sheets = datasheetsOf(records[EQUIPMENT_DATASHEETS], schedule)
    const custom = customMachinesOf(machinesOf(schedule))
    const without = withoutDatasheet(custom, sheets)

    return {
      found: `${completeText(sheets)} complete, ${custom.length - without.length} of ${custom.length} custom machines`,
      ...allProblems(
        tooFew(sheets, LEAST_DATASHEETS, "datasheets"),
        namedProblem("Not complete", incomplete(sheets)),
        namedProblem(
          "Custom machine without a datasheet",
          without.map(({ id }) => id)
        ),
        namedProblem(
          "No datasheet for any machine of",
          unitsWithoutDatasheet(unitIdsOf(schedule), sheets)
        )
      ),
    }
  },
}

export const utilityDemandComplete: GateCheck = {
  id: "CHK-04",
  check: "Utility demand filled in",
  screen: SITE_UTILITY_BALANCE,
  alsoScreens: [EQUIPMENT_SCHEDULE],
  limits: [],
  needed: () =>
    `Power factor filled in, every machine complete, and at least ${LEAST_OTHER_CONSUMERS} other consumer`,
  run: ({ records, limits }) => {
    const balance = utilityBalanceOf(records, limits)
    const all = [...balance.equipment, ...balance.other]
    const complete = all.filter(({ isComplete }) => isComplete).length

    const otherProblem =
      balance.other.length < LEAST_OTHER_CONSUMERS
        ? { problem: `Add at least ${LEAST_OTHER_CONSUMERS} other consumer.` }
        : {}

    return {
      found: `${complete} of ${all.length} consumers, ${flowText(balance.running.runningKw)} kW running`,
      ...allProblems(
        namedProblem("Not complete", incomplete(all)),
        otherProblem,
        powerFactorProblem(balance)
      ),
    }
  },
}

export const peakPowerWithinSupply: GateCheck = {
  id: "CHK-05",
  check: "Peak power within the site supply",
  screen: SITE_UTILITY_BALANCE,
  alsoScreens: [EQUIPMENT_SCHEDULE],
  limits: ["site_power_supply", "peak_startup_factor"],
  needed: (limits) => neededWithin("site_power_supply", limits),
  run: ({ records, limits }) => {
    const balance = utilityBalanceOf(records, limits)

    const { apparentKva } = balance.peak

    if (apparentKva === undefined) {
      return {
        found: "-",
        ...(limits.site_power_supply === null
          ? { problem: POWER_SUPPLY_NOT_SET }
          : powerFactorProblem(balance)),
      }
    }

    return withinLimit(apparentKva, limits.site_power_supply, {
      limit: "site_power_supply",
      called: "the supply",
      notSet: POWER_SUPPLY_NOT_SET,
      shown: checkAmount,
      over: (total, by) =>
        `The line needs ${total} at peak, ${by} over the site power supply.`,
    })
  },
}

export const peakWaterWithinSupply: GateCheck = {
  id: "CHK-06",
  check: "Peak water within the site supply",
  screen: SITE_UTILITY_BALANCE,
  alsoScreens: [EQUIPMENT_SCHEDULE],
  limits: ["site_water_supply", "peak_startup_factor"],
  needed: (limits) => neededWithin("site_water_supply", limits),
  run: ({ records, limits }) => {
    const balance = utilityBalanceOf(records, limits)

    return withinLimit(balance.peak.water, limits.site_water_supply, {
      limit: "site_water_supply",
      called: "the supply",
      notSet: WATER_SUPPLY_NOT_SET,
      shown: checkAmount,
      over: (total, by) =>
        `The line needs ${total} at peak, ${by} over the site water supply.`,
    })
  },
}

export const utilityInfraReady: GateCheck = {
  id: "CHK-07",
  check: "Utility infrastructure locked and big enough",
  screen: UTILITY_INFRA_CIVIL,
  alsoScreens: [EQUIPMENT_SCHEDULE, SITE_UTILITY_BALANCE],
  limits: [
    "peak_startup_factor",
    "water_storage_time",
    "generator_size_factor",
  ],
  needed: () => `At least ${LEAST_INFRA} rows, each complete, big enough and Locked`,
  run: ({ records, limits }) => {
    const rows = infraRowsOf(records, limits)

    // Without the power factor nobody can say whether a generator is big enough.
    const unknownSize = rows.some(
      ({ kind, needed }) => kind === GENERATOR && needed === undefined
    )

    const locked = rows.filter(({ isComplete, isLocked }) => isComplete && isLocked).length

    const tooSmall = rows.flatMap(({ id, bigEnough }, index) =>
      bigEnough === "No" ? [id || `row ${index + 1}`] : []
    )

    const unlocked = rows.flatMap(({ id, isComplete, isLocked }, index) =>
      isComplete && !isLocked ? [id || `row ${index + 1}`] : []
    )

    return {
      found: `${locked} of ${rows.length} locked`,
      ...allProblems(
        tooFew(rows, LEAST_INFRA, "rows"),
        namedProblem("Not complete", incomplete(rows)),
        namedProblem("Too small for the peak", tooSmall),
        unknownSize ? powerFactorProblem(utilityBalanceOf(records, limits)) : {},
        namedProblem("Not locked", unlocked)
      ),
    }
  },
}

export const civilTiesConfirmed: GateCheck = {
  id: "CHK-08",
  check: "Civil ties confirmed, with the client's part named",
  screen: UTILITY_INFRA_CIVIL,
  alsoScreens: [EQUIPMENT_SCHEDULE],
  limits: [],
  needed: () => `At least ${LEAST_CIVIL} rows, each complete and Confirmed`,
  run: ({ records }) => {
    const rows = civilRowsOf(records)

    const confirmed = rows.filter(
      ({ isComplete, isConfirmed }) => isComplete && isConfirmed
    ).length

    const unconfirmed = rows.flatMap(({ id, isComplete, isConfirmed }, index) =>
      isComplete && !isConfirmed ? [id || `row ${index + 1}`] : []
    )

    return {
      found: `${confirmed} of ${rows.length} confirmed`,
      ...allProblems(
        tooFew(rows, LEAST_CIVIL, "rows"),
        namedProblem("Not complete", incomplete(rows)),
        namedProblem("Not confirmed", unconfirmed)
      ),
    }
  },
}

// What the peak case of the approved line is worked out from, which the first line of
// P4.1 shows (lib/energy-balance.ts, seasonalCasesOf). The units are a field of P4.1.
const peakFields = [
  { tool: MASS_BALANCE, field: "streams" },
  { tool: ENERGY_BALANCE, field: "energyBalances" },
  { tool: ENERGY_BALANCE, field: "seasonalFactors" },
]

// The gate PG-4 at the end of P4 Equipment and utilities.
export const gate: Gate = {
  checks: [
    scheduleComplete,
    unitsHaveMachines,
    datasheetsComplete,
    utilityDemandComplete,
    peakPowerWithinSupply,
    peakWaterWithinSupply,
    utilityInfraReady,
    civilTiesConfirmed,
  ],
  releases: [
    {
      id: "REL-01",
      deliverable: "P4.1 Master Equipment Schedule & AC-PD Flags",
      owner: "DE",
    },
    {
      id: "REL-02",
      deliverable: "P4.2 Process Equipment Datasheets",
      owner: "DE",
    },
    {
      id: "REL-03",
      deliverable: "P4.3 Site Utility Balance (Power/Water/Air/Thermal)",
      owner: "AN",
    },
    {
      id: "REL-04",
      deliverable: "P4.4 Utility Buffer & Civil Tie-In Interface Spec",
      owner: "AN",
    },
  ],
  signsFor: {
    PL: "Civil exclusions and readiness for P5",
    DE: "Equipment schedule, datasheets and custom machines",
    AN: "Peak utility balance and site supply",
  },
  uses: peakFields.map((each) => ({ screen: EQUIPMENT_SCHEDULE, ...each })),
}
