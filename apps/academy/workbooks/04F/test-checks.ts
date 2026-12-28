import type { GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import { DOE_PLAN, PRE_TEST, RAW_TEST_DATA } from "@/lib/tool-id"

import { leastOf } from "../settled-tables"
import { runs } from "./doe-tables"
import { checks, uncertainty } from "./pre-test-tables"
import {
  highestText,
  isOver,
  uncertaintiesOf,
  uncertaintyLimitText,
} from "./pre-test-values"
import { loggedRuns, runsWith, validText } from "./raw-data-values"
import { FLAGGED, VALID } from "./run-log-table"
import { checkStates, clearedText, testingClearance } from "./testing-clearance"

// The checks on P6.2 and P6.3. The sheet has no IDs for them.

const wrong = (problem: string): ReturnType<typeof namedProblem> => ({
  problem,
})

const idsOf = (rows: readonly { id: string }[]) => rows.map(({ id }) => id)

export const testingCleared: GateCheck = {
  id: "CHK-03",
  check: "Pre-test checks cleared",
  screen: PRE_TEST,
  limits: [],
  needed: () => `At least ${checks.least} cleared, none on hold`,
  run: (work) => {
    const { missing } = testingClearance(work)

    return {
      found: clearedText(checkStates(work.records[PRE_TEST])),
      ...(missing !== undefined && { problem: missing }),
    }
  },
}

export const measuredExactly: GateCheck = {
  id: "CHK-04",
  check: "Measurements exact enough",
  screen: PRE_TEST,
  limits: ["max_relative_uncertainty"],
  needed: (limits) =>
    `At least ${uncertainty.least} quantities, each at most ${uncertaintyLimitText(limits)}`,
  run: ({ records, limits }) => {
    const all = uncertaintiesOf(records[PRE_TEST])
    const open = all.filter(({ isFinished }) => !isFinished)
    const finished = all.length - open.length

    const why = () => {
      if (finished < uncertainty.least) {
        return wrong(
          `Only ${finished} of ${uncertainty.least} ${uncertainty.plural} are complete.`
        )
      }

      return open.length > 0
        ? namedProblem("Not complete yet", idsOf(open))
        : namedProblem(
            `Over ${uncertaintyLimitText(limits)}`,
            idsOf(all.filter((each) => isOver(each, limits)))
          )
    }

    return { found: highestText(all), ...why() }
  },
}

export const dataComplete: GateCheck = {
  id: "CHK-05",
  check: "Test data complete",
  screen: RAW_TEST_DATA,
  alsoScreens: [DOE_PLAN],
  limits: ["min_doe_runs", "min_replicates"],
  needed: (limits) =>
    `Every run Valid or Excluded, at least ${leastOf(runs, limits)} valid`,
  run: (work) => {
    const all = loggedRuns(work.records[RAW_TEST_DATA], work)
    const least = leastOf(runs, work.limits)
    const valid = runsWith(all, VALID).length

    const open = namedProblem(
      "Not complete yet",
      idsOf(all.filter(({ isComplete }) => !isComplete))
    )

    const flagged = namedProblem("Still flagged", idsOf(runsWith(all, FLAGGED)))

    const why = () => {
      if (open.problem) {
        return open
      }

      if (flagged.problem) {
        return wrong(`${flagged.problem} Make it Valid or Excluded.`)
      }

      return valid < least
        ? wrong(`Only ${valid} of ${least} runs are valid.`)
        : {}
    }

    return { found: `${validText(all)} valid`, ...why() }
  },
}
