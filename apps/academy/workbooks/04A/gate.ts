import type { Gate, GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import type { LimitsNow } from "@/lib/project-limits"
import {
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"

import { clarifications } from "./clarification-table"
import { objectives, questions } from "./inquiry-tables"
import { leastOf, rowStates, settledCount } from "./settled-rows"
import {
  boundaries,
  gaps,
  problems,
  stakeholders,
  type RegisterTable,
} from "./tables"

// Passes when every table has its least number of finished rows and every row is
// settled. A row with an ID and nothing else is neither. The sheet counts any row
// with a first cell typed.
function settledCheck({
  tables,
  ...check
}: Pick<GateCheck, "id" | "check" | "screen" | "alsoScreens"> & {
  tables: readonly RegisterTable[]
}): GateCheck {
  const { screen } = check

  const needed = (limits: LimitsNow) =>
    tables
      .map((table) => `${leastOf(table, limits)} ${table.plural}`)
      .join(", ")

  return {
    ...check,
    limits: tables.flatMap(({ limit }) => (limit ? [limit] : [])),
    needed: (limits) => `At least ${needed(limits)}`,
    run: ({ records, limits }) => {
      const payload = records[screen]

      const [short] = tables.flatMap((table) => {
        const least = leastOf(table, limits)

        const finished = rowStates(table, payload, records).filter(
          ({ isFinished }) => isFinished
        ).length

        return finished < least
          ? [`Only ${finished} of ${least} ${table.plural} are complete.`]
          : []
      })

      const open = tables.flatMap((table) =>
        rowStates(table, payload, records).flatMap(({ id, isSettled }) =>
          isSettled ? [] : [id]
        )
      )

      return {
        found: tables
          .map(
            (table) =>
              `${settledCount(table, payload, records)} ${table.foundAs ?? table.plural}`
          )
          .join(", "),
        ...(short ? { problem: short } : namedProblem("Not settled yet", open)),
      }
    },
  }
}

// One check for each screen of the phase. The brief on P1.4 says how each stands.
export const problemsFramed = settledCheck({
  id: "CHK-01",
  check: "Problems free of solution bias, gaps routed",
  screen: PROBLEM_FILTER,
  tables: [problems, gaps],
})

export const contextAgreed = settledCheck({
  id: "CHK-02",
  check: "Stakeholders aligned, boundaries locked",
  screen: STAKEHOLDER_CONTEXT,
  tables: [stakeholders, boundaries],
})

export const inquiryTraced = settledCheck({
  id: "CHK-03",
  check: "Every question and objective traces to a problem",
  screen: RESEARCH_AIMS,
  alsoScreens: [PROBLEM_FILTER],
  tables: [objectives, questions],
})

export const clarificationsClosed: GateCheck = {
  ...settledCheck({
    id: "CHK-04",
    check: "No open clarifications",
    screen: RESEARCH_BRIEF,
    tables: [clarifications],
  }),
  needed: () => "At least 1 clarification, 0 open",
}

// The gate RG-1 at the end of P1. The sheet's own CHK-04 is the release list, which
// is checked as the phase is submitted, and its REL-05 the supervisor's approval.
export const gate: Gate = {
  checks: [problemsFramed, contextAgreed, inquiryTraced, clarificationsClosed],
  releases: [
    {
      id: "REL-01",
      deliverable: "P1.1 Problem Register & Knowledge Gaps",
      owner: "PL / DE",
    },
    {
      id: "REL-02",
      deliverable: "P1.2 Stakeholder Map & Context Canvas",
      owner: "PL / DE",
    },
    {
      id: "REL-03",
      deliverable: "P1.3 Research Aim, Objectives & RQs",
      owner: "DE / AN",
    },
    {
      id: "REL-04",
      deliverable: "P1.4 Stakeholder Clarification Log",
      owner: "PL",
    },
  ],
  signsFor: {
    PL: "Completeness and clarifications",
    DE: "Bias removal, objectives and hypotheses",
    AN: "Testability and lab slots",
  },
}
