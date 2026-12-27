import { defineTool } from "@imhogen/engine/tools/define-tool"

import { HYPOTHESIS_RESULT, REFUTED } from "./verdicts"

// A sample for development and tests (server/workbook-tools.ts), from the tab P6.4 of
// 04F, so that the experiments can disprove an idea.

export const hypothesisResult = defineTool({
  id: HYPOTHESIS_RESULT,
  name: "Hypothesis result",
  workbook: "04F",
  tier: "both",
  fields: [
    {
      key: "verdict",
      label: "Verdict",
      type: "select",
      options: ["Supported", REFUTED],
      required: true,
    },
  ],
})
