import type { Gate, GateCheck } from "@/lib/gate"
import {
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"

import { settledCheck } from "../settled-tables"
import { clarifications } from "./clarification-table"
import { objectives, questions } from "./inquiry-tables"
import { boundaries, gaps, problems, stakeholders } from "./tables"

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
