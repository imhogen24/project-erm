import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { textOf } from "@/lib/cell-values"
import {
  hoursIn,
  hoursProblems,
  isCompared,
  totalsOfHours,
  varianceOf,
  type Hours,
} from "@/lib/closing-hours"
import type { CustomMachine } from "@/lib/custom-machines"
import {
  tableOf,
  type GateCheck,
  type GateWork,
  type LastPhaseApproved,
} from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { isNeededOn } from "@/lib/needed-rows"
import { VAULT_LOCK } from "@/lib/tool-id"
import { NEEDED, NOTHING } from "@/workbooks/03H/tag-tables"
import {
  CHECKLIST_ROWS,
  customMachinesTable,
  EFFORT_ROWS,
  effortTable,
  RATINGS,
  vaultChecklistTable,
} from "@/workbooks/03H/vault-tables"
import {
  AT_APPROVAL,
  DONE,
  NOT_NEEDED,
  OPTIONAL,
  type ChecklistStatus,
} from "@/workbooks/closing-tables"

// The sums and rules of 03H-P8.3, for its page as it is typed, the server, the check of
// its phase, the PDF and the export.

type Work = LastPhaseApproved | undefined

type VaultAround = Pick<GateWork, "approvedWork"> & {
  customMachines?: readonly CustomMachine[]
}

// By how many percent the hours may differ from the estimate.
const MOST_VARIANCE = 10

// ---- 1. The closing checklist ----

export const vaultChecklistOf = (
  machines: readonly CustomMachine[],
  isFinished: boolean
): ChecklistStatus[] =>
  CHECKLIST_ROWS.map(({ id }) => {
    if (id === "ARC-03") {
      // A machine that waits counts as handed over: it can be started later.
      return machines.length > 0 ? DONE : NOT_NEEDED
    }

    if (id === "ARC-04") {
      return OPTIONAL
    }

    return isFinished ? DONE : AT_APPROVAL
  })

// ---- 2. The hours ----

type Effort = {
  short: string
  isNeeded: boolean
  cells: JsonObject
  hours: Hours
}

// With no approved work nobody knows the route, so every row is needed.
function effortOf(values: JsonObject | undefined, work: Work): Effort[] {
  const rows = tableOf(values, effortTable.key)
  const route = (work?.phases ?? []).map(({ workbook }) => workbook)

  return EFFORT_ROWS.map(({ short, needs }, index) => {
    const cells = rows[index] ?? {}

    return {
      short,
      isNeeded: route.length === 0 || isNeededOn(needs, route),
      cells,
      hours: hoursIn(cells),
    }
  })
}

const neededEffortOf = (values: JsonObject | undefined, work: Work) =>
  effortOf(values, work).filter(({ isNeeded }) => isNeeded)

// A total shows two decimals at most, as the variances do.
const shownHours = (hours: string) =>
  hours === "" ? "" : String(Math.round(Number(hours) * 100) / 100)

export function vaultTotals(values: JsonObject | undefined, work: Work) {
  const totals = totalsOfHours(
    neededEffortOf(values, work).map(({ hours }) => hours),
    MOST_VARIANCE
  )

  return {
    ...totals,
    estimatedHours: shownHours(totals.estimatedHours),
    actualHours: shownHours(totals.actualHours),
  }
}

// ---- Live values and wrong answers ----

// They say where the project and its machines stand today, and no answer. A signature
// does not end when a machine is started.
export const vaultStanding: readonly string[] = [
  vaultChecklistTable.key,
  customMachinesTable.key,
]

export const vaultValues = (
  values: JsonObject,
  { approvedWork, customMachines = [] }: VaultAround
): JsonObject => ({
  [vaultChecklistTable.key]: vaultChecklistOf(
    customMachines,
    approvedWork?.isFinished === true
  ).map((status) => ({ status })),
  [customMachinesTable.key]: customMachines.map((machine) => ({ ...machine })),
  [effortTable.key]: effortOf(values, approvedWork).map(
    ({ isNeeded, hours }) =>
      isNeeded
        ? { needed: NEEDED, ...varianceOf(hours) }
        : { needed: NOT_NEEDED, variance: NOTHING, variancePercent: NOTHING }
  ),
  ...vaultTotals(values, approvedWork),
})

export const vaultProblems = (
  values: JsonObject,
  { approvedWork }: VaultAround
): FieldError[] =>
  effortOf(values, approvedWork).flatMap(({ isNeeded, cells }, row) =>
    isNeeded ? hoursProblems(cells, { field: effortTable.key, row }) : []
  )

// ---- The check on the phase page ----

const isLogged = ({ cells, hours }: Effort) =>
  isCompared(hours) &&
  textOf(cells.finding) !== undefined &&
  RATINGS.includes(textOf(cells.rating) ?? "")

export const hoursLogged: GateCheck = {
  id: "G-8.3",
  check: "Hours logged",
  screen: VAULT_LOCK,
  limits: [],
  needed: () => "Every needed row",
  run: ({ records, approvedWork }) => {
    const rows = neededEffortOf(records[VAULT_LOCK], approvedWork)

    const missing = rows.flatMap((row) => (isLogged(row) ? [] : [row.short]))

    return {
      found: `${rows.length - missing.length} of ${rows.length}`,
      ...namedProblem("Not complete", missing),
    }
  },
}

// A complete set of answers for the route of the approved work, for tests.
export const passingVaultAnswers = (work: Work): JsonObject => ({
  [effortTable.key]: effortOf(undefined, work).map(({ isNeeded }, index) => ({
    phase: EFFORT_ROWS[index]!.phase,
    ...(isNeeded && {
      finding: "It took as long as we thought.",
      estimated: 10,
      actual: 10,
      rating: "On Target",
    }),
  })),
})
