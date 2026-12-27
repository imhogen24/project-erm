import type { Gate, GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import type { LimitsNow } from "@/lib/project-limits"
import { PROBLEM_FILTER, STAKEHOLDER_CONTEXT } from "@/lib/tool-id"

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
}: Pick<GateCheck, "id" | "check" | "screen"> & {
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

        const finished = rowStates(table, payload).filter(
          ({ isFinished }) => isFinished
        ).length

        return finished < least
          ? [`Only ${finished} of ${least} ${table.plural} are complete.`]
          : []
      })

      const open = tables.flatMap((table) =>
        rowStates(table, payload).flatMap(({ id, isSettled }) =>
          isSettled ? [] : [id]
        )
      )

      return {
        found: tables
          .map((table) => `${settledCount(table, payload)} ${table.plural}`)
          .join(", "),
        ...(short ? { problem: short } : namedProblem("Not settled yet", open)),
      }
    },
  }
}

// The gate RG-1 at the end of P1, as far as its screens are built, for development
// and tests only. The issue that builds the other two screens adds their checks and
// release rows, and makes it `gate`.
export const unfinishedGate: Gate = {
  checks: [
    settledCheck({
      id: "CHK-01",
      check: "Problems free of solution bias, gaps routed",
      screen: PROBLEM_FILTER,
      tables: [problems, gaps],
    }),
    settledCheck({
      id: "CHK-02",
      check: "Stakeholders aligned, boundaries locked",
      screen: STAKEHOLDER_CONTEXT,
      tables: [stakeholders, boundaries],
    }),
  ],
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
  ],
  signsFor: {
    PL: "Completeness and clarifications",
    DE: "Bias removal, objectives and hypotheses",
    AN: "Testability and lab slots",
  },
}
