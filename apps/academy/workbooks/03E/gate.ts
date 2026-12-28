import { controlVariablesOf, interlocksOf } from "@/lib/control-limits"
import { allProblems, type Gate, type GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { CONTROL_LIMITS } from "@/lib/tool-id"

import { settledCount } from "../settled-tables"
import { hazopChecks } from "./hazop-checks"
import { instrumentChecks, tooFew } from "./instrument-checks"
import {
  interlocks,
  LEAST_INTERLOCKS,
  LEAST_VARIABLES,
  variables,
} from "./tables"

const idsOf = (rows: readonly { id: string }[]) => rows.map(({ id }) => id)

export const limitsDefined: GateCheck = {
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

export const interlocksVerified: GateCheck = {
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

// The gate PG-5 at the end of P5 Controls and hazards.
export const gate: Gate = {
  checks: [
    limitsDefined,
    interlocksVerified,
    ...instrumentChecks,
    ...hazopChecks,
  ],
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
    {
      id: "REL-04",
      deliverable: "P5.3 5x5 IEC 61882 HAZOP Register & Safeguards",
      owner: "AN",
    },
  ],
  signsFor: {
    CA: "ISA-5.1 P&IDs & PLC I/O parity",
    AN: "5x5 HAZOP & IEC 61511 safeguards",
    PL: "Phase completeness & release pack",
  },
}
