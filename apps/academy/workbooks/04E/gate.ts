import type { JsonObject } from "@imhogen/engine/db/schema"

import type { Gate, GateCheck, GateResult } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import type { LimitsNow } from "@/lib/project-limits"
import {
  REQS_AND_CONSTRAINTS,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"

import { leastOf, rowStates, type RegisterTable } from "../settled-tables"
import { approachCosts, capacityOf, onlyApproach } from "./feasibility"
import {
  approaches,
  BASELINE,
  PRIMARY,
  requirements,
} from "./requirement-tables"
import { gaps, subsystems } from "./subsystem-tables"
import { readiness } from "./trade-tables"
import {
  FEASIBILITY_RESULT,
  NOT_FEASIBLE,
  TOO_LITTLE_EVIDENCE,
} from "./verdicts"

// The checks ask only that the work is complete, so that a team with a bad result can
// submit too.

const tooFew = (finished: number, least: number, plural: string) =>
  `Only ${finished} of ${least} ${plural} are complete.`

// The finished rows of the tables of one screen, "6 requirements, 3 approaches", and what
// is missing: too few finished rows first, then those that are not finished.
function completeness(
  tables: readonly RegisterTable[],
  payload: JsonObject | undefined,
  limits: LimitsNow
): ReturnType<GateCheck["run"]> {
  const each = tables.map((table) => {
    const states = rowStates(table, payload)

    const open = states.flatMap(({ id, isFinished }) =>
      isFinished ? [] : [id]
    )

    return {
      plural: table.plural,
      least: leastOf(table, limits),
      finished: states.length - open.length,
      open,
    }
  })

  const short = each.find(({ finished, least }) => finished < least)

  return {
    found: each
      .map(({ finished, plural }) => `${finished} ${plural}`)
      .join(", "),
    ...(short
      ? { problem: tooFew(short.finished, short.least, short.plural) }
      : namedProblem(
          "Not complete yet",
          each.flatMap(({ open }) => open)
        )),
  }
}

const requirementsComplete: GateCheck = {
  id: "CHK-01",
  check: "Requirements and approaches complete",
  screen: REQS_AND_CONSTRAINTS,
  limits: ["min_feasibility_requirements"],
  needed: (limits) =>
    `At least ${leastOf(requirements, limits)} requirements and ${approaches.least} approaches, all complete, one ${PRIMARY}, one ${BASELINE}`,
  run: ({ records, limits }) => {
    const payload = records[REQS_AND_CONSTRAINTS]

    const { found, problem } = completeness(
      [requirements, approaches],
      payload,
      limits
    )

    const missing = ([PRIMARY, BASELINE] as const).find(
      (choice) => !onlyApproach(payload, choice)
    )

    const wrong = problem ?? (missing && `Pick one approach as ${missing}.`)

    return { found, ...(wrong !== undefined && { problem: wrong }) }
  },
}

const subsystemsComplete: GateCheck = {
  id: "CHK-02",
  check: "Subsystems and gaps complete",
  screen: SUBSYSTEMS_AND_TRL,
  limits: ["min_subsystems"],
  needed: (limits) =>
    `At least ${leastOf(subsystems, limits)} subsystems and ${gaps.least} gaps, all complete`,
  run: ({ records, limits }) =>
    completeness([subsystems, gaps], records[SUBSYSTEMS_AND_TRL], limits),
}

const costsComplete: GateCheck = {
  id: "CHK-03",
  check: "Costs and readiness complete",
  screen: TRADE_STUDY_AND_SUPPLY,
  alsoScreens: [REQS_AND_CONSTRAINTS],
  // The ceiling stops nothing here. P5.3 shows each approach against it, so the Limits
  // page names this phase and this check.
  limits: ["capex_ceiling"],
  needed: () =>
    `The target capacity, the fuel cost of every approach and at least ${readiness.least} readiness rows, all complete`,
  run: (work) => {
    const study = work.records[TRADE_STUDY_AND_SUPPLY]
    const { found, problem } = completeness([readiness], study, work.limits)
    const each = approachCosts(work, study)

    const missing = each.flatMap(({ id, fuel }) =>
      fuel === undefined ? [id] : []
    )

    const wrong =
      problem ??
      (capacityOf(study) === undefined
        ? "Fill in the target capacity."
        : // With no approach at all, no cost is missing and none is there.
          each.length === 0
          ? tooFew(0, approaches.least, approaches.plural)
          : namedProblem("Fuel cost missing", missing).problem)

    return {
      found: `${each.length - missing.length} ${approaches.plural}, ${found}`,
      ...(wrong !== undefined && { problem: wrong }),
    }
  },
}

const results = new Map<unknown, GateResult["result"]>([
  [NOT_FEASIBLE, "not_feasible"],
  [TOO_LITTLE_EVIDENCE, "not_enough_evidence"],
])

// The checks and the release list of P5.1 to P5.3, and the result of the sample screen,
// for development and tests until P5.4 is there.
export const unfinishedGate: Gate = {
  checks: [requirementsComplete, subsystemsComplete, costsComplete],
  releases: [
    {
      id: "REL-01",
      deliverable: "P5.1 Mandatory Reqs & Candidate Approaches",
      owner: "DE",
    },
    {
      id: "REL-02",
      deliverable: "P5.2 Subsystem Decomposition & NASA TRL Log",
      owner: "DE",
    },
    {
      id: "REL-03",
      deliverable: "P5.3 CAPEX/OPEX Trade Study & Supply Audit",
      owner: "AN",
    },
  ],
  signsFor: {},
  result: (records) => {
    const verdict = records[FEASIBILITY_RESULT]?.verdict
    const result = results.get(verdict)

    return (
      result && { result, found: String(verdict), screen: FEASIBILITY_RESULT }
    )
  },
}
