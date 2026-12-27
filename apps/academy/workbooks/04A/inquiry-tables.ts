import { PROBLEM_FILTER } from "@/lib/tool-id"

import {
  keptId,
  laterPhase,
  list,
  longText,
  NO,
  register,
  text,
  YES,
} from "./tables"
import { problemsOfQuestions, tracedObjectives } from "./traces"

// The two tables of P1.3 as data. Later phases pick their rows by ID.

const DRAFT = "Draft"

// Filled in by inquiry.ts.
const workedOut = (key: string, label: string) => ({
  key,
  label,
  type: "text" as const,
  systemFilled: true,
  wraps: true as const,
})

export const objectives = register({
  key: "objectives",
  label: "Specific research objectives",
  least: 3,
  plural: "objectives",
  settledWhen: { status: "Locked" },
  traced: tracedObjectives,
  count: { key: "settledObjectives", label: "Objectives traced" },
  columns: [
    keptId("Obj ID", "OBJ-", "lastObjective"),
    {
      key: "problems",
      label: "Linked Problem",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: PROBLEM_FILTER,
          field: "problems",
          column: "id",
          describedBy: "need",
        },
      ],
      showUnpicked: "Problems with no objective",
      required: true,
    },
    longText("statement", "Specific Research Objective Statement"),
    longText("criterion", "Measurable Success Criterion"),
    text("method", "Assessment Method"),
    text("metric", "Target Metric"),
    workedOut("traceable", "Traceable?"),
    list("status", "Status", ["Locked", DRAFT], DRAFT),
  ],
})

export const questions = register({
  key: "questions",
  label: "Research questions & testable hypotheses",
  least: 4,
  limit: "min_research_questions",
  plural: "research questions",
  foundAs: "questions",
  settledWhen: { answerable: YES, status: "Verified" },
  traced: (payload, records) =>
    problemsOfQuestions(payload, records).map((found) => found.length > 0),
  count: { key: "settledQuestions", label: "Questions verified" },
  columns: [
    keptId("RQ ID", "RQ-", "lastQuestion"),
    {
      key: "objectives",
      label: "Linked Objective",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        { field: "objectives", column: "id", describedBy: "statement" },
      ],
      showUnpicked: "Objectives with no question",
      required: true,
    },
    workedOut("tracesTo", "Traces to"),
    longText("question", "Research Question"),
    longText("hypothesis", "Testable Hypothesis (H1)"),
    // One cell in the sheet. A hypothesis cannot be tested when one is missing.
    text("independent", "Independent Variable (IV)"),
    text("dependent", "Dependent Variable (DV)"),
    laterPhase("downstream", "Downstream Phase"),
    list("answerable", "Answerable?", [YES, NO], NO),
    list("status", "Status", ["Verified", DRAFT], DRAFT),
  ],
})
