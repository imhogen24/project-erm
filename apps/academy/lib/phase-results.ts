import { usedUpThings, type PhaseResult, type UsedUp } from "@/db/project-lists"

// The bad results a phase can end with, in one list. A gate names one (`result` in
// lib/gate.ts), and everything that follows from it is here and never in a workbook.

type ResultRules = {
  name: string
  // Whether the supervisor may still approve the phase the ordinary way.
  allowsApproval: boolean
  // Whether opening only the thesis asks what has run out.
  asksUsedUp: boolean
  // What the phase did, when an approval with this result keeps the project from
  // feeding a linked one, also without a thesis-only pass.
  blocksLinked?: string
}

export const phaseResultRules: Record<PhaseResult, ResultRules> = {
  not_feasible: {
    name: "The idea is not feasible",
    allowsApproval: false,
    asksUsedUp: false,
    blocksLinked: "found the idea not feasible",
  },
  not_enough_evidence: {
    name: "Not enough evidence",
    allowsApproval: true,
    asksUsedUp: true,
  },
  disproved: {
    name: "Tests disprove the idea",
    allowsApproval: true,
    asksUsedUp: false,
    blocksLinked: "disproved the idea",
  },
  // Set by a submission that asks for a thesis-only pass (lib/failed-tests.ts), never
  // by a workbook.
  tests_failed: {
    name: "Tests still fail",
    allowsApproval: false,
    asksUsedUp: false,
  },
}

export const resultName = (result: PhaseResult) => phaseResultRules[result].name

export { usedUpThings, type UsedUp }

export const usedUpNames = {
  time: "Time",
  budget: "Budget",
} as const satisfies Record<UsedUp, string>

export const THESIS_ONLY = "Thesis only"

export const passMessages = {
  notAllowed: "This result does not allow a thesis-only pass.",
  testsPassNow: "Every check passes now. Reload the page, then approve.",
  onlyThesis: "The idea is not feasible, so only the thesis can open.",
} as const
