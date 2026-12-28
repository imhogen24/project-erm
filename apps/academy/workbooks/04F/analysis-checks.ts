import type { GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { ANALYSIS_AND_NCR, DOE_PLAN, RAW_TEST_DATA } from "@/lib/tool-id"

import { hypotheses } from "./doe-tables"
import { closedText, ncrStates, questionProblem } from "./ncr-table"
import { NO_VERDICT, refutedNote, supportedText, verdictsOf } from "./verdicts"

// The checks on P6.4. The sheet has no IDs for them.

export const hypothesesJudged: GateCheck = {
  id: "CHK-06",
  check: "Every hypothesis has a verdict",
  screen: ANALYSIS_AND_NCR,
  alsoScreens: [DOE_PLAN, RAW_TEST_DATA],
  limits: [],
  needed: () => `At least ${hypotheses.least} hypotheses, each with a verdict`,
  // A refuted hypothesis passes: an honest negative result can be submitted.
  run: ({ records }) => {
    const all = verdictsOf(records)
    const complete = all.filter(({ isComplete }) => isComplete).length
    const note = refutedNote(all)

    const { problem } =
      all.length < hypotheses.least
        ? {
            problem: `Only ${complete} of ${hypotheses.least} ${hypotheses.plural} are complete.`,
          }
        : namedProblem(
            "No verdict yet",
            all.flatMap(({ id, verdict }) =>
              verdict === NO_VERDICT ? [id] : []
            )
          )

    return {
      found: `${supportedText(all)} supported`,
      ...(problem !== undefined ? { problem } : note !== undefined && { note }),
    }
  },
}

export const deviationsClosed: GateCheck = {
  id: "CHK-07",
  check: "Every deviation closed",
  screen: ANALYSIS_AND_NCR,
  limits: [],
  needed: () => "The question answered, every deviation complete and Closed",
  run: ({ records }) => {
    const payload = records[ANALYSIS_AND_NCR]
    const states = ncrStates(payload, records)
    const unanswered = questionProblem(payload)

    const idsWhere = (holds: (state: (typeof states)[number]) => boolean) =>
      states.filter(holds).map(({ id }) => id)

    const open = namedProblem(
      "Not complete yet",
      idsWhere(({ isFinished }) => !isFinished)
    )

    return {
      found: closedText(payload, states),
      ...(unanswered !== undefined
        ? { problem: unanswered }
        : open.problem
          ? open
          : namedProblem(
              "Not closed",
              idsWhere(({ isSettled }) => !isSettled)
            )),
    }
  },
}
