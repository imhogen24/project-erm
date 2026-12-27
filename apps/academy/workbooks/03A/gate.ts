import type { Gate, GateCheck } from "@/lib/gate"
import { correctionCounts } from "@/lib/process-corrections"
import { counted, gembaCounts, outOf, scopeTallies } from "@/lib/process-map"
import {
  figuresOf,
  isBelowTarget,
  leastSteps,
  leastStepsText,
  percentText,
  stepsOf,
  targetText,
} from "@/lib/process-steps"
import {
  GEMBA_AND_ISSUES,
  PROCESS_SEQUENCE,
  SCOPE_AND_SIPOC,
  STAKEHOLDER_REVIEW,
} from "@/lib/tool-id"

import {
  LEAST_CORRECTIONS,
  LEAST_ISSUES,
  LEAST_OBSERVATIONS,
  LEAST_STAGES,
  LEAST_STAKEHOLDERS,
} from "./columns"

const MOST_NAMED = 5

// "Not settled yet: BND-02, STK-03." It names five at most, then how many more.
export function naming(says: string, ids: readonly string[]): string[] {
  const more = ids.length - MOST_NAMED
  const named = ids.slice(0, MOST_NAMED).join(", ")

  return ids.length === 0
    ? []
    : [`${says}: ${named}${more > 0 ? ` and ${more} more` : ""}.`]
}

export const problemOf = (problems: readonly string[]) =>
  problems.length > 0 ? { problem: problems.join(" ") } : {}

export const tooFew = (count: number, least: number, says: string) =>
  count < least ? [says] : []

export const boundaryLocked: GateCheck = {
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
        ...naming("Not settled yet", [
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

export const floorLogged: GateCheck = {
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

export const stepsMapped: GateCheck = {
  id: "CHK-03",
  check: "Steps mapped and PCE worked out",
  screen: PROCESS_SEQUENCE,
  limits: ["target_pce", "min_process_steps"],
  needed: (limits) => `At least ${leastStepsText(limits)} steps, and a PCE`,
  run: ({ records, limits }) => {
    const { steps, pce } = figuresOf(stepsOf(records[PROCESS_SEQUENCE]))
    const found = `${counted(steps, "step")}, PCE ${percentText(pce)}`

    const problems = [
      ...tooFew(
        steps,
        leastSteps(limits),
        `Only ${steps} of ${leastStepsText(limits)} steps are complete.`
      ),
      // Without a finished step, the times of the others are not known.
      ...(steps > 0 && pce === undefined ? ["No step has a time yet."] : []),
    ]

    // The team measures the process as it is, so a low PCE never fails.
    if (problems.length === 0 && pce !== undefined) {
      return isBelowTarget(pce, limits)
        ? {
            found,
            note: `PCE is below the target of ${targetText(limits)}. Improve it in P2.`,
          }
        : { found }
    }

    return { found, ...problemOf(problems) }
  },
}

// It reads the screens the corrections pick from too, only to know that each picked row
// is still there. What to correct is on its own screen, so it names no other.
export const correctionsClosed: GateCheck = {
  id: "CHK-04",
  check: "Stakeholder corrections closed",
  screen: STAKEHOLDER_REVIEW,
  limits: [],
  needed: () => `At least ${LEAST_CORRECTIONS} corrections, none open`,
  run: ({ records }) => {
    const { all, closed, open } = correctionCounts(
      records[STAKEHOLDER_REVIEW],
      records
    )

    return {
      found: `${closed} of ${all} closed`,
      ...problemOf([
        ...tooFew(
          all,
          LEAST_CORRECTIONS,
          `Only ${all} of ${LEAST_CORRECTIONS} corrections are complete.`
        ),
        ...naming("Still open", open),
      ]),
    }
  },
}

// The gate PG-1 at the end of P1, from the tab PG-1 Gate Sign-Off of 03A. The sheet's
// CHK-05 is the release list itself, and REL-05 the supervisor's approval.
export const gate: Gate = {
  checks: [boundaryLocked, floorLogged, stepsMapped, correctionsClosed],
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
    {
      id: "REL-03",
      deliverable: "P1.3 Current-State Process Sequence & VSM Graphic",
      owner: "DE / AN",
    },
    {
      id: "REL-04",
      deliverable: "P1.4 Stakeholder Walkthrough & Corrections Log",
      owner: "PL",
    },
  ],
  signsFor: {
    PL: "Boundary, SIPOC and stakeholder walkthrough",
    DE: "Floor observations and the order of the steps",
    AN: "Cycle and wait times, and PCE",
  },
}
