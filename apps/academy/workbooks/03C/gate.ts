import {
  drySolidsText,
  parametersOf,
  settledText,
  unitCounts,
  unitOperationsOf,
  type CheckedRow,
} from "@/lib/design-basis"
import { allProblems, type Gate, type GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { DESIGN_BASIS } from "@/lib/tool-id"

import { LEAST_UNITS } from "./tables"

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

// The gate PG-3 at the end of P3, from the tab PG-3 Gate Sign-Off of 03C, for
// development and tests until all four screens are built. The stage that builds the
// others adds CHK-03 to CHK-07 and REL-02 to REL-04, and makes this `gate`.
export const unfinishedGate: Gate = {
  checks: [basisLocked, unitsOnDiagram],
  releases: [
    {
      id: "REL-01",
      deliverable: "P3.1 Process Design Basis & BFD/PFD Flowsheet",
      owner: "DE",
    },
  ],
  signsFor: {
    PL: "Release list and calendar",
    DE: "Design basis, BFD/PFD and stream table",
    AN: "Wet/dry basis, energy and seasonal margin",
  },
}
