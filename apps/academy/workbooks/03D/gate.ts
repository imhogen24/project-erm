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
import { namedProblem } from "@/lib/named-problem"
import {
  ENERGY_BALANCE,
  EQUIPMENT_DATASHEETS,
  EQUIPMENT_SCHEDULE,
  MASS_BALANCE,
} from "@/lib/tool-id"

import { LEAST_DATASHEETS, LEAST_MACHINES } from "./equipment"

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

// What the peak case of the approved line is worked out from, which the first line of
// P4.1 shows (lib/energy-balance.ts, seasonalCasesOf). The units are a field of P4.1.
const peakFields = [
  { tool: MASS_BALANCE, field: "streams" },
  { tool: ENERGY_BALANCE, field: "energyBalances" },
  { tool: ENERGY_BALANCE, field: "seasonalFactors" },
]

// The gate PG-4 as far as the first two screens go. P4.3 and P4.4 bring the rest, and
// with them it becomes `gate`.
export const unfinishedGate: Gate = {
  checks: [scheduleComplete, unitsHaveMachines, datasheetsComplete],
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
  ],
  signsFor: {
    PL: "Civil exclusions and readiness for the P&IDs",
    DE: "Equipment schedule, datasheets and AC-PD flags",
    AN: "Peak utility balance and site supply",
  },
  uses: peakFields.map((each) => ({ screen: EQUIPMENT_SCHEDULE, ...each })),
}
