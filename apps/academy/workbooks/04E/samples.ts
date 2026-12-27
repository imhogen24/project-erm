import { defineTool } from "@imhogen/engine/tools/define-tool"

import {
  FEASIBILITY_RESULT,
  NOT_FEASIBLE,
  TOO_LITTLE_EVIDENCE,
} from "./verdicts"

// A sample for development and tests (server/workbook-tools.ts), from the tab P5.4 of
// 04E, so that a research project can end its feasibility phase in every way.

export const feasibilityResult = defineTool({
  id: FEASIBILITY_RESULT,
  name: "Feasibility result",
  workbook: "04E",
  tier: "both",
  fields: [
    {
      key: "verdict",
      label: "Feasibility Verdict",
      type: "select",
      options: [
        "Feasible",
        "Conditionally Feasible",
        NOT_FEASIBLE,
        TOO_LITTLE_EVIDENCE,
      ],
      required: true,
    },
    {
      key: "basis",
      label: "Basis for the verdict",
      type: "longText",
      required: true,
    },
  ],
})
