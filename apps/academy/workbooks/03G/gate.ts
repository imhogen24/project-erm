import type { Gate, GateCheck } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import type { LimitKey, LimitsNow } from "@/lib/project-limits"
import { correctionsOf, releasesOf } from "@/lib/sop-release"
import { amountText } from "@/lib/space-slp"
import { PARAMS_AND_SAFETY, SCOPE_AND_TWI, SOP_RELEASE } from "@/lib/tool-id"
import {
  sopsOf,
  sopsWithout,
  stepsOf,
  totalMinutesOf,
} from "@/lib/work-instructions"
import {
  limitsOfP5,
  limitsUsedText,
  safetyChecksOf,
  settingsOf,
} from "@/lib/work-settings"

import { leastOf, type RegisterTable } from "../settled-tables"
import { corrections } from "./release-tables"
import { LEAST_SOPS, sops, steps } from "./scope-tables"
import { parameters, safety } from "./settings-tables"

// The checks at the end of P7. The sheet has no numbers for them. Each says the first
// thing that is wrong.

type Row = { id: string; isComplete: boolean }

type Problem = { problem?: string }

const limitsRead = ({ limit }: RegisterTable): LimitKey[] =>
  limit ? [limit] : []

const atLeast = (table: RegisterTable, limits: LimitsNow) => {
  const least = leastOf(table, limits)

  return `At least ${least} ${least === 1 ? table.plural.replace(/s$/, "") : table.plural}`
}

const firstOf = (...problems: readonly Problem[]): Problem => {
  const problem = problems.find((each) => each.problem !== undefined)?.problem

  return problem === undefined ? {} : { problem }
}

const tooFew = (complete: number, least: number, plural: string): Problem =>
  complete < least
    ? { problem: `Only ${complete} of ${least} ${plural} are complete.` }
    : {}

// The rows for which something is so, by their IDs, or by their place without one.
const namesOf = <Of extends { id: string }>(
  rows: readonly Of[],
  isNamed: (row: Of) => boolean
) =>
  rows.flatMap((row, index) =>
    isNamed(row) ? [row.id || `row ${index + 1}`] : []
  )

const incomplete = (
  table: RegisterTable,
  rows: readonly Row[],
  limits: LimitsNow
): Problem =>
  firstOf(
    tooFew(
      rows.filter(({ isComplete }) => isComplete).length,
      leastOf(table, limits),
      table.plural
    ),
    namedProblem(
      "Not complete",
      namesOf(rows, ({ isComplete }) => !isComplete)
    )
  )

const countText = <Of>(rows: readonly Of[], counts: (row: Of) => boolean) =>
  `${rows.filter(counts).length} of ${rows.length}`

export const sopsDefined: GateCheck = {
  id: "CHK-01",
  check: "SOPs defined",
  screen: SCOPE_AND_TWI,
  limits: limitsRead(sops),
  needed: (limits) => `${atLeast(sops, limits)}, each complete`,
  run: ({ records, limits }) => {
    const all = sopsOf(records[SCOPE_AND_TWI])

    return {
      found: countText(all, ({ isComplete }) => isComplete),
      ...incomplete(sops, all, limits),
    }
  },
}

export const stepsComplete: GateCheck = {
  id: "CHK-02",
  check: "Work steps complete with visuals",
  screen: SCOPE_AND_TWI,
  limits: limitsRead(steps),
  needed: (limits) =>
    `${atLeast(steps, limits)}, each complete with a visual reference, and one for every SOP`,
  run: ({ records, limits }) => {
    const payload = records[SCOPE_AND_TWI]
    const all = stepsOf(payload)

    return {
      found: `${countText(all, ({ isComplete, hasVisual }) => isComplete && hasVisual)}, ${amountText(totalMinutesOf(payload), " min")}`,
      ...firstOf(
        incomplete(steps, all, limits),
        namedProblem(
          "No visual reference",
          namesOf(all, ({ hasVisual }) => !hasVisual)
        ),
        namedProblem("No step for", sopsWithout(sopsOf(payload), all))
      ),
    }
  },
}

export const limitsSet: GateCheck = {
  id: "CHK-03",
  check: "Operating limits set",
  screen: PARAMS_AND_SAFETY,
  limits: limitsRead(parameters),
  needed: (limits) =>
    `${atLeast(parameters, limits)}, each complete, and every limit of P5 used`,
  run: ({ records, limits }) => {
    const all = settingsOf(records)
    const ofP5 = limitsOfP5(records)
    const complete = countText(all, ({ isComplete }) => isComplete)

    return {
      found: ofP5
        ? `${complete}, P5 limits ${limitsUsedText(records)}`
        : complete,
      ...firstOf(
        incomplete(parameters, all, limits),
        namedProblem("Not used from P5", ofP5?.unused ?? [])
      ),
    }
  },
}

export const safetyVerified: GateCheck = {
  id: "CHK-04",
  check: "PPE and lock-out verified",
  screen: PARAMS_AND_SAFETY,
  alsoScreens: [SCOPE_AND_TWI],
  limits: limitsRead(safety),
  needed: (limits) =>
    `${atLeast(safety, limits)}, each complete and verified, and one for every SOP`,
  run: ({ records, limits }) => {
    const all = safetyChecksOf(records)

    return {
      found: countText(all, ({ isVerified }) => isVerified),
      ...firstOf(
        incomplete(safety, all, limits),
        namedProblem(
          "Not verified",
          namesOf(all, ({ isVerified }) => !isVerified)
        ),
        namedProblem(
          "No safety check for",
          sopsWithout(sopsOf(records[SCOPE_AND_TWI]), all)
        )
      ),
    }
  },
}

export const correctionsClosed: GateCheck = {
  id: "CHK-05",
  check: "Walkthrough corrections closed",
  screen: SOP_RELEASE,
  limits: limitsRead(corrections),
  needed: (limits) =>
    `${atLeast(corrections, limits)}, each complete and closed`,
  run: ({ records, limits }) => {
    const all = correctionsOf(records)

    return {
      found: countText(all, ({ isComplete, isOpen }) => isComplete && !isOpen),
      ...firstOf(
        incomplete(corrections, all, limits),
        namedProblem(
          "Still open",
          namesOf(all, ({ isOpen }) => isOpen)
        )
      ),
    }
  },
}

export const sopsIssued: GateCheck = {
  id: "CHK-06",
  check: "SOPs issued",
  screen: SOP_RELEASE,
  alsoScreens: [SCOPE_AND_TWI, PARAMS_AND_SAFETY],
  limits: [],
  needed: () =>
    "Every SOP complete, with its PPE and lock-out verified, its visuals attached, and issued",
  run: ({ records }) => {
    const all = releasesOf(records)

    return {
      found: countText(all, ({ isIssued }) => isIssued),
      ...firstOf(
        // With no SOP at all there is nothing issued.
        all.length === 0 ? tooFew(0, LEAST_SOPS, sops.plural) : {},
        // A row that is only marked issued too early says why below.
        namedProblem(
          "Not complete",
          namesOf(all, ({ isFilledIn }) => !isFilledIn)
        ),
        namedProblem(
          "PPE and lock-out not verified",
          namesOf(all, ({ isSynced }) => !isSynced)
        ),
        namedProblem(
          "No visuals",
          namesOf(all, ({ hasVisuals }) => !hasVisuals)
        ),
        namedProblem(
          "Not issued",
          namesOf(all, ({ isMarkedIssued }) => !isMarkedIssued)
        )
      ),
    }
  },
}

// The gate PG-7 at the end of P7 Standard work. "Max Open Safety Gaps" of the sheet is
// fixed at 0 in CHK-04 and is no limit, as safety is not waived.
export const gate: Gate = {
  checks: [
    sopsDefined,
    stepsComplete,
    limitsSet,
    safetyVerified,
    correctionsClosed,
    sopsIssued,
  ],
  releases: [
    {
      id: "REL-01",
      deliverable: "P7.1 SOP Scope & TWI Job Breakdown Pack",
      owner: "DE",
    },
    {
      id: "REL-02",
      deliverable: "P7.2 Controlled Operating Params & Tooling List",
      owner: "DE",
    },
    {
      id: "REL-03",
      deliverable: "P7.2 PPE & LOTO Isolation Matrix",
      owner: "TE",
    },
    {
      id: "REL-04",
      deliverable: "Visual SOP OPLs & LOTO Diagrams",
      owner: "DE",
    },
    {
      id: "REL-05",
      deliverable: "P7.3 Walkthrough Log & Controlled SOP Binder",
      owner: "PL",
    },
  ],
  signsFor: {
    DE: "TWI breakdown and operating parameters",
    TE: "PPE and lock-out verification",
    PL: "Operator walkthrough and release pack",
  },
}
