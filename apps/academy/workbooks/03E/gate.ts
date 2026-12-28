import { controlVariablesOf, interlocksOf } from "@/lib/control-limits"
import { allProblems, type Gate, type GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { CONTROL_LIMITS } from "@/lib/tool-id"

import { settledCount } from "../settled-tables"
import { instrumentChecks, tooFew } from "./instrument-checks"
import {
  interlocks,
  LEAST_INTERLOCKS,
  LEAST_VARIABLES,
  variables,
} from "./tables"

const idsOf = (rows: readonly { id: string }[]) => rows.map(({ id }) => id)

const limitsDefined: GateCheck = {
  id: "CHK-01",
  check: "Limits defined for every critical variable",
  screen: CONTROL_LIMITS,
  limits: [],
  needed: () =>
    `At least ${LEAST_VARIABLES} variables, each with an alarm, a trip and a layer`,
  run: ({ records }) => {
    const payload = records[CONTROL_LIMITS]
    const rows = controlVariablesOf(payload)

    return {
      found: settledCount(variables, payload),
      ...allProblems(
        tooFew(rows.length, LEAST_VARIABLES, "variables"),
        namedProblem(
          "Limits not complete",
          idsOf(rows.filter(({ isDefined }) => !isDefined))
        )
      ),
    }
  },
}

const interlocksVerified: GateCheck = {
  id: "CHK-02",
  check: "Interlocks verified",
  screen: CONTROL_LIMITS,
  limits: [],
  needed: () => `At least ${LEAST_INTERLOCKS} interlocks, each complete and on Yes`,
  run: ({ records }) => {
    const payload = records[CONTROL_LIMITS]
    const rows = interlocksOf(payload)

    return {
      found: settledCount(interlocks, payload),
      ...allProblems(
        tooFew(rows.length, LEAST_INTERLOCKS, "interlocks"),
        namedProblem(
          "Not complete",
          idsOf(rows.filter(({ isComplete }) => !isComplete))
        ),
        namedProblem(
          "Not verified",
          idsOf(
            rows.filter(
              ({ isComplete, isVerified }) => isComplete && !isVerified
            )
          )
        )
      ),
    }
  },
}

// The part of the gate PG-5 that is built, for development and tests. The issue that
// finishes P5 Controls and hazards moves it to `built` (workbooks/gates.ts).
export const unfinishedGate: Gate = {
  checks: [limitsDefined, interlocksVerified, ...instrumentChecks],
  releases: [
    {
      id: "REL-01",
      deliverable: "P5.1 Control Philosophy & SIS Interlock Matrix",
      owner: "CA",
    },
    {
      id: "REL-02",
      deliverable: "P5.2 ISA-5.1 Master Instrument Index & PLC I/O",
      owner: "CA",
    },
    { id: "REL-03", deliverable: "Issued P&IDs", owner: "CA" },
  ],
  signsFor: {
    PL: "Phase 5 completeness and readiness for P6",
    AN: "Hazard study and safeguards",
    CA: "Control limits, interlocks, P&IDs and PLC signals",
  },
}
