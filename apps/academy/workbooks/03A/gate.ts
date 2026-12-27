import type { Gate, GateCheck } from "@/lib/gate"
import { gembaCounts, outOf, scopeTallies } from "@/lib/process-map"
import { GEMBA_AND_ISSUES, SCOPE_AND_SIPOC } from "@/lib/tool-id"

import {
  LEAST_ISSUES,
  LEAST_OBSERVATIONS,
  LEAST_STAGES,
  LEAST_STAKEHOLDERS,
} from "./columns"

const MOST_NAMED = 5

// "Not settled yet: BND-02, STK-03." It names five at most, then how many more.
function notSettled(ids: readonly string[]): string[] {
  const more = ids.length - MOST_NAMED
  const named = ids.slice(0, MOST_NAMED).join(", ")

  return ids.length === 0
    ? []
    : [`Not settled yet: ${named}${more > 0 ? ` and ${more} more` : ""}.`]
}

const problemOf = (problems: readonly string[]) =>
  problems.length > 0 ? { problem: problems.join(" ") } : {}

const tooFew = (count: number, least: number, says: string) =>
  count < least ? [says] : []

const boundaryLocked: GateCheck = {
  id: "CHK-01",
  check: "Boundary and SIPOC locked",
  screen: SCOPE_AND_SIPOC,
  limits: [],
  needed: () =>
    `4 of 4 boundaries, all of at least ${LEAST_STAKEHOLDERS} interviewed, all of at least ${LEAST_STAGES} SIPOC stages`,
  run: ({ records }) => {
    const { boundaries, stakeholders, stages } = scopeTallies(
      records[SCOPE_AND_SIPOC]
    )

    return {
      found: `${outOf(boundaries)} boundaries, ${outOf(stakeholders)} interviewed, ${outOf(stages)} SIPOC stages`,
      ...problemOf([
        ...notSettled([
          ...boundaries.open,
          ...stakeholders.open,
          ...stages.open,
        ]),
        ...tooFew(
          stakeholders.all,
          LEAST_STAKEHOLDERS,
          `${stakeholders.all} of ${LEAST_STAKEHOLDERS} stakeholders.`
        ),
        ...tooFew(
          stages.all,
          LEAST_STAGES,
          `${stages.all} of ${LEAST_STAGES} SIPOC stages.`
        ),
      ]),
    }
  },
}

const counted = (count: number, one: string) =>
  `${count} ${one}${count === 1 ? "" : "s"}`

const floorLogged: GateCheck = {
  id: "CHK-02",
  check: "What happens on the floor is logged",
  screen: GEMBA_AND_ISSUES,
  limits: [],
  needed: () =>
    `At least ${LEAST_OBSERVATIONS} observations and ${LEAST_ISSUES} issues`,
  run: ({ records }) => {
    const { observations, issues } = gembaCounts(records[GEMBA_AND_ISSUES])

    return {
      found: `${counted(observations, "observation")}, ${counted(issues, "issue")}`,
      ...problemOf([
        ...tooFew(
          observations,
          LEAST_OBSERVATIONS,
          `Only ${observations} of ${LEAST_OBSERVATIONS} observations are complete.`
        ),
        ...tooFew(
          issues,
          LEAST_ISSUES,
          `Only ${issues} of ${LEAST_ISSUES} issues are complete.`
        ),
      ]),
    }
  },
}

// The gate PG-1 at the end of P1, from the tab PG-1 Gate Sign-Off of 03A. For
// development and tests, until P1.3 and P1.4 are built with their checks CHK-03
// and CHK-04 and the rows REL-03 and REL-04. The sheet's CHK-05 is the release
// list itself, and REL-05 the supervisor's approval.
export const unfinishedGate: Gate = {
  checks: [boundaryLocked, floorLogged],
  releases: [
    {
      id: "REL-01",
      deliverable: "P1.1 Process Boundary & SIPOC Pack + Canvas",
      owner: "PL / DE",
    },
    {
      id: "REL-02",
      deliverable: "P1.2 Gemba Field Observations & Known Issues Log",
      owner: "DE",
    },
  ],
  signsFor: {
    PL: "Boundary, SIPOC and stakeholder walkthrough",
    DE: "Floor observations and the order of the steps",
    AN: "Cycle and wait times, and PCE",
  },
}
