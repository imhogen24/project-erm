import {
  NOT_PASSED,
  PASSED,
  STAGE_VERIFICATION,
  gateStatuses,
  qualityGates,
} from "@/lib/stage-verification"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const interlocks = "2.0 System hardware release interlocks"

// RND.D1.2, KeyShot Stage Verification, Workbook 14 Tier 1. It opens once
// RND.D1.1 locks. The Lead Engineer, the sheet's RD&BI Reviewer, sets each of
// the five quality gates TRUE or FALSE, and for a FALSE one writes what is
// wrong and what the AE must fix; the AE reads it on the record. The app
// counts the gates passed and reads the release line from them as they are
// set (lib/stage-verification.ts). Submitting, once every gate is TRUE,
// locks it and stamps the release token (server/rendering/
// stage-verification.ts), which opens RND.D1.3.
export const rndD12 = defineTool({
  id: STAGE_VERIFICATION,
  name: "KeyShot Stage Verification",
  workbook: "wb14",
  tier: 1,
  locksOnSubmit: true,
  submitWhen: [
    {
      field: "gates",
      column: "status",
      is: PASSED,
      namesRows: true,
      message: "Every gate must be TRUE",
    },
  ],
  fields: [
    {
      key: "gates",
      label: "Logical interactive verification gates",
      type: "table",
      required: true,
      onlyFixedRows: true,
      rowName: { column: "sn", fallback: "Gate" },
      fixedRows: qualityGates.map(([sn, gate, threshold]) => ({
        sn,
        gate,
        threshold,
      })),
      section: "1.0 Logical interactive verification gates",
      columns: [
        { key: "sn", label: "SN", type: "text" },
        { key: "gate", label: "Quality Gate Parameters", type: "text" },
        {
          key: "status",
          label: "Validation Status (TRUE/FALSE)",
          type: "select",
          required: true,
          options: gateStatuses,
          startsAs: NOT_PASSED,
          tones: { [PASSED]: "good", [NOT_PASSED]: "bad" },
        },
        {
          key: "threshold",
          label: "Target Threshold Requirements",
          type: "text",
        },
        {
          key: "variation",
          label: "Identified Variation / Errors",
          type: "text",
        },
        {
          key: "correctiveAction",
          label: "Corrective Action Required",
          type: "text",
        },
      ],
    },
    {
      key: "verifiedSignals",
      label: "Total Verified Signals",
      type: "number",
      systemFilled: true,
      section: interlocks,
    },
    {
      key: "release",
      label: "Critical Security Release",
      type: "text",
      systemFilled: true,
      section: interlocks,
    },
    {
      key: "token",
      label: "Execution Manifest Token",
      type: "text",
      systemFilled: true,
      systemNote: "Lock active",
      section: interlocks,
    },
  ],
})
