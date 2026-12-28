import { defineTool } from "@imhogen/engine/tools/define-tool"

import { PROOF_AND_BOUNDARY, TRIAL_LOG } from "@/lib/tool-id"

import { lastNumber, totalInWords } from "../totals"
import { criteria } from "./proof-tables"
import { TRIALS_CLEARED, TRIALS_ON_HOLD } from "./trial-clearance"
import {
  inputsSet,
  issuesTable,
  readingsGrid,
  rigInputs,
  TRIAL_LOCK,
  trialsTable,
} from "./trial-tables"

const ofTrials = { section: "Trial totals" }

const ofIssues = { section: "Issue totals" }

// P7.4: the controlled trials against the criteria of P7.1, the chart of one criterion
// against its limits, and the issue log. Results, dates and both grids stay locked while
// trialClearance holds the rig.
export const trialLog = defineTool({
  id: TRIAL_LOG,
  name: "Trial Execution Log",
  workbook: "04G",
  tier: "both",
  fields: [
    {
      key: "clearance",
      label: "Trials",
      type: "text",
      systemFilled: true,
      tones: { [TRIALS_CLEARED]: "good" },
      warns: { startsWith: TRIALS_ON_HOLD },
    },
    // Why the results and grids are locked, and empty while they are not.
    {
      key: TRIAL_LOCK,
      label: "Trials locked",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
    rigInputs,
    lastNumber("lastInput"),
    trialsTable,
    lastNumber("lastTrial"),
    inputsSet,
    readingsGrid,
    {
      key: "chartCriterion",
      label: "Criterion on the chart",
      type: "select",
      options: [],
      optionsFrom: {
        tool: PROOF_AND_BOUNDARY,
        field: criteria.field.key,
        column: "criterion",
      },
      required: false,
      section: "Chart",
    },
    {
      key: "trialChart",
      label: "Trial readings against limits",
      type: "diagram",
      kind: "chart",
      from: {},
      worksFrom: [readingsGrid.key, trialsTable.key, "chartCriterion"],
      name: { column: "trial", label: "Trial" },
      series: [
        { column: "reading", as: "bars", label: "Reading" },
        { column: "lowest", as: "line", label: "Lowest allowed" },
        { column: "highest", as: "line", label: "Highest allowed" },
      ],
    },
    { ...totalInWords("passed", "Passed"), ...ofTrials },
    { ...totalInWords("failed", "Failed"), ...ofTrials },
    { ...totalInWords("notRun", "Not run"), ...ofTrials },
    issuesTable,
    lastNumber("lastIssue"),
    { ...totalInWords("issuesClosed", "Issues closed"), ...ofIssues },
    { ...totalInWords("issuesOpen", "Open issues"), ...ofIssues },
    { ...totalInWords("maxOpenIssues", "Most allowed"), ...ofIssues },
  ],
})
