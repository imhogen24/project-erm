import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PROBLEM_FILTER } from "@/lib/tool-id"

import { registerFields } from "../settled-tables"
import { gaps, problems } from "./tables"

// P1.1: what the team sees, what is really needed and the solution somebody already
// had in mind, each apart, and then what is not known yet. It starts empty: the
// project form's problem statement may already name a solution.
export const problemFilter = defineTool({
  id: PROBLEM_FILTER,
  name: "Problem & Bias Filter",
  workbook: "04A",
  tier: "both",
  fields: [
    ...registerFields(problems, "lastProblem"),
    ...registerFields(gaps, "lastGap"),
  ],
})
