import { ACCEPTANCE_FORM } from "@/lib/acceptance-form"
import {
  DIMENSIONAL_AUDIT,
  FAIL,
  PASS,
  passOrFail,
  yesNo,
} from "@/lib/dimensional-audit"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Audit metadata"

const log = "2.0 Critical dimension log"

const disposition = "3.0 Audit disposition"

// D9.3, Dimensional Audit Report, Workbook 9 on both tiers, run after run
// (`manyRecords.runs`). The app starts Run 1 once D9.2's first run locks,
// and each later run after rework, on the last run's lines. The QA Officer
// logs each critical dimension against its drawing, with the variance the
// app works out, marks it PASS or FAIL, answers 3.0 in step with the lines
// (server/quality/dimensional-audit.ts), signs and submits. The Lead
// Engineer approves, which locks the run as Passed or Failed, or sends it
// back.
export const d93 = defineTool({
  id: DIMENSIONAL_AUDIT,
  name: "Dimensional Audit Report",
  workbook: "wb09",
  tier: "both",
  signInTurn: { order: ["leSignature"], approves: "leSignature" },
  manyRecords: {
    noun: "Run",
    field: "run",
    runs: {
      failsWhen: [{ field: "dimensions", column: "status", is: FAIL }],
    },
    listed: ["run", "qaOfficer"],
  },
  submitNeeds: [
    {
      field: "qaSignature",
      message: "Sign as the QA Officer before submitting",
    },
  ],
  fields: [
    {
      key: "run",
      label: "Run",
      type: "number",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "qaOfficer",
      label: "QA Officer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["QA"] },
      section: metadata,
    },
    {
      key: "drawing",
      label: "Reference Drawing #",
      type: "pdfPreview",
      source: { tool: ACCEPTANCE_FORM },
      section: metadata,
    },
    {
      key: "measurementTools",
      label: "Measurement Tools Used",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "dimensions",
      label: log,
      type: "table",
      required: true,
      columns: [
        {
          key: "feature",
          label: "Feature / Dimension Description",
          type: "text",
          required: true,
        },
        {
          key: "nominal",
          label: "Nominal Spec (mm)",
          type: "number",
          required: true,
        },
        {
          key: "tolerance",
          label: "Tolerance Zone (mm)",
          type: "text",
          required: true,
        },
        {
          key: "actual",
          label: "Actual Measured (mm)",
          type: "number",
          required: true,
        },
        {
          key: "variance",
          label: "Variance",
          type: "text",
          systemFilled: true,
          computed: { difference: "actual", less: "nominal", signed: true },
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: passOrFail,
          tones: { [PASS]: "good", [FAIL]: "bad" },
          required: true,
        },
      ],
    },
    {
      key: "withinTolerance",
      label:
        "Did all critical datums and dimensions fall within acceptable tolerances?",
      type: "select",
      options: yesNo,
      required: true,
      section: disposition,
    },
    {
      key: "ncrNumbers",
      label: "If FAIL, the D9.5 NCR Number generated",
      type: "text",
      systemFilled: true,
      systemNote: "Filled in with the NCRs raised when the run locks",
      section: disposition,
    },
    {
      key: "qaSignature",
      label: "QA Officer Signature",
      type: "signature",
      signedBy: ["QA"],
      section: disposition,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the QA Officer signs",
      section: disposition,
    },
    {
      key: "leSignature",
      label: "Lead Engineer Approval",
      type: "signature",
      signedBy: ["LE"],
      section: disposition,
    },
  ],
})
