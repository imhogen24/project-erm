import {
  believeText,
  isFull,
  isViable,
  judge,
  NO_BUDGET_CAP,
  openRisksOf,
  samePaths,
  scoreBelow,
  totalText,
} from "@/lib/concept-choice"
import { allProblems, idsWithout, tableOf, type GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { limitOf, NOT_SET, numberText } from "@/lib/project-limits"
import { BELIEVE_AND_PUGH, CONCEPT_SYNTHESIS } from "@/lib/tool-id"

import { CLOSED, LEAST_CONCEPTS } from "./concept-lists"

// The checks of AG-2 on the concepts. All of them work the verdicts, the scores and the
// winner out again from the saved answers and the limits (lib/concept-choice.ts).

export const conceptsScreened: GateCheck = {
  id: "G-2.4",
  check: `At least ${LEAST_CONCEPTS} concepts screened`,
  screen: CONCEPT_SYNTHESIS,
  limits: ["budget_cap"],
  needed: () => `${LEAST_CONCEPTS} concepts, no two the same`,
  run: (work) => {
    const { concepts } = judge(work)
    const count = concepts.length
    const isCapSet = work.limits.budget_cap !== null

    const unscreened = concepts.filter(
      ({ screening, path }) => (isCapSet && !screening) || !isFull(path)
    )

    return {
      found: `${count} ${count === 1 ? "concept" : "concepts"}, ${concepts.filter(isViable).length} viable`,
      ...allProblems(
        isCapSet ? {} : { problem: NO_BUDGET_CAP },
        count < LEAST_CONCEPTS
          ? { problem: `${count} of ${LEAST_CONCEPTS} concepts.` }
          : {},
        namedProblem(
          "Not screened yet",
          unscreened.map(({ id }) => id)
        ),
        ...samePaths(concepts).map((problem) => ({ problem }))
      ),
    }
  },
}

const believeLimit = limitOf("min_believe_score")

const limitText = (limit: number | null) =>
  limit === null ? NOT_SET : numberText(limit, believeLimit.decimals)

export const winnerReliable: GateCheck = {
  id: "G-2.5",
  check: "The winner is reliable",
  screen: BELIEVE_AND_PUGH,
  limits: ["budget_cap", "min_believe_score"],
  needed: ({ min_believe_score: limit }) =>
    `Pass, Believe at least ${limitText(limit)}`,
  run: (work) => {
    const { winner, noWinner } = judge(work)
    const limit = work.limits.min_believe_score

    if (!winner) {
      return { found: "No winner", problem: noWinner }
    }

    const { id, screening, notMet, believe = 0, pugh } = winner

    return {
      found: `${id}, Believe ${believeText(believe)}, Pugh ${totalText(pugh)}`,
      ...allProblems(
        screening?.verdict === "pass"
          ? {}
          : {
              problem: `${id} wins but does not meet every Fixed specification${notMet.length > 0 ? `: ${notMet.join(", ")}` : ""}.`,
            },
        limit !== null && believe >= limit
          ? {}
          : {
              problem: `${id} has a Believe score of ${scoreBelow(believe, limit ?? 1)}, below ${limitText(limit)}.`,
            }
      ),
    }
  },
}

export const risksClosed: GateCheck = {
  id: "G-2.7",
  check: "Zero open concept risks",
  screen: BELIEVE_AND_PUGH,
  limits: [],
  needed: () => "0",
  run: ({ records }) => {
    const rows = tableOf(records[BELIEVE_AND_PUGH], "risks")

    return {
      found: String(openRisksOf(records[BELIEVE_AND_PUGH]).length),
      ...(rows.length === 0
        ? { problem: "No risks are filled in yet." }
        : namedProblem(
            "Still open",
            idsWithout(rows, ({ status }) => status === CLOSED)
          )),
    }
  },
}
