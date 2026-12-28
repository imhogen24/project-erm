import { defineTool } from "@imhogen/engine/tools/define-tool"

import { ANALYSIS_AND_NCR } from "@/lib/tool-id"

import { NO, YES } from "../settled-tables"
import { summaryTable } from "../summary-table"
import { lastNumber, totalInWords } from "../totals"
import { ANY_DEVIATION, ncrs } from "./ncr-table"
import { summaryRows } from "./summary-rows"
import {
  DISPROVED,
  IDEA_SUPPORTED,
  NO_VERDICT,
  REFUTED,
  SUPPORTED,
} from "./verdicts"

const told = (key: string, label: string) => ({
  key,
  label,
  type: "text" as const,
  systemFilled: true,
  wraps: true as const,
})

const short = (key: string, label: string) => ({
  ...told(key, label),
  isShort: true as const,
})

const ofVerdicts = (key: string, label: string) => ({
  ...totalInWords(key, label),
  section: "Hypothesis totals",
})

// P6.4: what the tests say of each hypothesis, what the team makes of it, and what went
// wrong on the way. The verdicts are worked out in verdicts.ts, and nobody types one.
export const analysisAndNcr = defineTool({
  id: ANALYSIS_AND_NCR,
  name: "Analysis & NCR Report",
  workbook: "04F",
  tier: "both",
  fields: [
    {
      key: "verdicts",
      label: "Hypothesis verification",
      type: "table",
      readOnly: true,
      workedOut: { noteFrom: "noVerdict" },
      columns: [
        short("hypothesis", "Exp ID"),
        told("response", "Response"),
        told("runs", "Runs Judged"),
        {
          key: "target",
          label: "Target",
          type: "longText",
          systemFilled: true,
        },
        short("used", "Runs Used"),
        short("mean", "Mean"),
        short("lowest", "Lowest"),
        short("highest", "Highest"),
        told("found", "Found"),
        told("ifRefuted", "If Refuted"),
        {
          key: "verdict",
          label: "Verdict",
          type: "select",
          options: [SUPPORTED, REFUTED, NO_VERDICT],
          systemFilled: true,
          tones: {
            [SUPPORTED]: "good",
            [REFUTED]: "bad",
            [NO_VERDICT]: "bad",
          },
        },
      ],
    },
    {
      key: "noVerdict",
      label: "Why there is no verdict",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
    ofVerdicts("supported", "Hypotheses supported"),
    {
      ...ofVerdicts("outcome", "Outcome"),
      tones: { [IDEA_SUPPORTED]: "good", [DISPROVED]: "bad" },
    },
    {
      key: "effects",
      label: "Main effects",
      type: "table",
      readOnly: true,
      workedOut: {},
      columns: [
        told("factor", "Factor"),
        told("response", "Response"),
        short("low", "Mean at Low"),
        short("center", "Mean at Center"),
        short("high", "Mean at High"),
        short("effect", "Effect"),
      ],
    },
    {
      key: "plots",
      label: "DOE main effects, interaction & residual normality plots",
      type: "drawing",
      required: true,
    },
    {
      key: "conclusion",
      label: "What the tests show",
      type: "longText",
      required: true,
    },
    {
      key: ANY_DEVIATION,
      label: "Did anything go wrong during the tests?",
      type: "select",
      options: [YES, NO],
      required: true,
      // So that the text above it has a box of its own.
      section: "Deviations",
    },
    ncrs.field,
    lastNumber("lastNcr"),
    { ...totalInWords("ncrsClosed", "NCRs closed"), section: "NCR totals" },
    summaryTable("summary", "Phase summary", summaryRows),
  ],
})
