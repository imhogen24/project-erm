import type { JsonObject } from "@imhogen/engine/db/schema"

import type { Gate, GateCheck, GateResult, GateWork } from "@/lib/gate"
import { namedProblem } from "@/lib/named-problem"
import type { LimitsNow } from "@/lib/project-limits"
import {
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"

import { leastOf, rowStates, type RegisterTable } from "../settled-tables"
import { FAILED, PASSED } from "../summary-table"
import { approachCosts, capacityOf, onlyApproach } from "./feasibility"
import {
  approaches,
  BASELINE,
  PRIMARY,
  requirements,
} from "./requirement-tables"
import { risks } from "./risk-tables"
import { gaps, subsystems } from "./subsystem-tables"
import { readiness } from "./trade-tables"
import { conditionalIds, feasibilityPoints } from "./verdict-points"
import {
  CONDITIONALLY_FEASIBLE,
  FEASIBLE,
  NOT_FEASIBLE,
  TOO_LITTLE_EVIDENCE,
} from "./verdicts"

// CHK-01 to CHK-04 ask only that each screen is complete, so that a team with a bad
// result can submit too. CHK-05 checks that the chosen verdict fits the five points.

const tooFew = (finished: number, least: number, plural: string) =>
  `Only ${finished} of ${least} ${plural} are complete.`

// The finished rows of the tables of one screen, "6 requirements, 3 approaches", and what
// is missing: too few finished rows first, then those that are not finished.
function completeness(
  tables: readonly RegisterTable[],
  payload: JsonObject | undefined,
  limits: LimitsNow,
  records: GateWork["records"] = {}
): ReturnType<GateCheck["run"]> {
  const each = tables.map((table) => {
    const states = rowStates(table, payload, records)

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

const risksScored: GateCheck = {
  id: "CHK-04",
  check: "Risks scored",
  screen: RISK_AND_GO_NO_GO,
  alsoScreens: [SUBSYSTEMS_AND_TRL],
  limits: [],
  needed: () => `At least ${risks.least} risks, all complete`,
  run: ({ records, limits }) =>
    completeness([risks], records[RISK_AND_GO_NO_GO], limits, records),
}

const resultFitsNumbers: GateCheck = {
  id: "CHK-05",
  check: "The result fits the numbers",
  screen: RISK_AND_GO_NO_GO,
  alsoScreens: [
    REQS_AND_CONSTRAINTS,
    SUBSYSTEMS_AND_TRL,
    TRADE_STUDY_AND_SUPPLY,
  ],
  limits: [
    "min_feasibility_requirements",
    "min_subsystems",
    "min_average_trl",
    "capex_ceiling",
    "max_payback_years",
  ],
  needed: () =>
    "A verdict backed by all five points, or a negative verdict",
  run: (work) => {
    const points = feasibilityPoints(work)
    const passed = points.filter(({ status }) => status === PASSED).length
    const failed = points.filter(({ status }) => status === FAILED)
    const verdict = work.records[RISK_AND_GO_NO_GO]?.verdict

    if (
      verdict !== FEASIBLE &&
      verdict !== CONDITIONALLY_FEASIBLE &&
      verdict !== NOT_FEASIBLE &&
      verdict !== TOO_LITTLE_EVIDENCE
    ) {
      return {
        found: `No verdict, ${passed} of ${points.length} points pass`,
        problem: "Pick a verdict on P5.4.",
      }
    }

    const found = `${verdict}, ${passed} of ${points.length} points pass`

    if (verdict === NOT_FEASIBLE || verdict === TOO_LITTLE_EVIDENCE) {
      return {
        found,
        note:
          failed.length === 0
            ? "All five points pass."
            : `Points that fail: ${failed.map(({ section }) => section).join(", ")}.`,
      }
    }

    if (failed.length > 0) {
      return { found, problem: failed[0]!.reason }
    }

    if (verdict === FEASIBLE) {
      const { problem: conditional } = namedProblem(
        "Still conditional",
        conditionalIds(work)
      )

      if (conditional !== undefined) {
        return {
          found,
          problem: `${conditional} Pick Conditionally Feasible.`,
        }
      }
    }

    return { found }
  },
}

const results = new Map<unknown, GateResult["result"]>([
  [NOT_FEASIBLE, "not_feasible"],
  [TOO_LITTLE_EVIDENCE, "not_enough_evidence"],
])

// The gate RG-5.
export const gate: Gate = {
  checks: [
    requirementsComplete,
    subsystemsComplete,
    costsComplete,
    risksScored,
    resultFitsNumbers,
  ],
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
    {
      id: "REL-04",
      deliverable: "P5.4 FMEA Risk Register & Verdict Report",
      owner: "AN",
    },
  ],
  signsFor: {
    DE: "Requirements, TRL and supply readiness",
    AN: "Payback and risks",
    PL: "Gap routing and release list",
  },
  result: (records) => {
    const verdict = records[RISK_AND_GO_NO_GO]?.verdict
    const result = results.get(verdict)

    return (
      result && { result, found: String(verdict), screen: RISK_AND_GO_NO_GO }
    )
  },
}
