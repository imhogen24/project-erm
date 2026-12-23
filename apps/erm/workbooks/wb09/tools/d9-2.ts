import {
  FAIL,
  NOT_APPLICABLE,
  PASS,
  VISUAL_INSPECTION,
  methods,
  ncrAnswers,
  passOrFail,
  severities,
  surfaceChecks,
  yesNo,
} from "@/lib/visual-inspection"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Inspection metadata"

const checklist = "2.0 Surface quality checklist"

const disposition = "3.0 Visual disposition"

const onFail = (message: string) => ({
  column: "result",
  is: FAIL,
  message,
})

// D9.2, Visual Inspection Log, Workbook 9 on both tiers, run after run
// (`manyRecords.runs`). The app starts Run 1 once D9.1 locks, and each
// later run after rework, on the last run's answers. The QA Officer marks
// the five surface checks Pass or Fail, giving a failed one its location,
// severity and corrective action, answers 3.0 in step with the checks
// (server/quality/visual-inspection.ts), signs and submits, which locks the
// run as Passed or Failed. Nobody approves it.
export const d92 = defineTool({
  id: VISUAL_INSPECTION,
  name: "Visual Inspection Log",
  workbook: "wb09",
  tier: "both",
  locksOnSubmit: true,
  manyRecords: {
    noun: "Run",
    field: "run",
    runs: { failsWhen: [{ field: "checks", column: "result", is: FAIL }] },
    listed: ["run", "inspectionDate", "qaOfficer"],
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
      key: "timeStarted",
      label: "Time Started",
      type: "time",
      required: true,
      section: metadata,
    },
    {
      key: "inspectionDate",
      label: "Inspection Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "method",
      label: "Inspection Method",
      type: "select",
      options: methods,
      required: true,
      section: metadata,
    },
    {
      key: "checks",
      label: checklist,
      type: "table",
      required: true,
      fixedRows: surfaceChecks,
      onlyFixedRows: true,
      columns: [
        {
          key: "parameter",
          label: "Inspection Parameter",
          type: "text",
          required: true,
        },
        {
          key: "result",
          label: "Pass/Fail",
          type: "select",
          options: passOrFail,
          tones: { [PASS]: "good", [FAIL]: "bad" },
          required: true,
        },
        {
          key: "location",
          label: "Defect Location",
          type: "text",
          requiredWhen: onFail("Say where the defect is"),
        },
        {
          key: "severity",
          label: "Severity",
          type: "select",
          options: severities,
          startsAs: NOT_APPLICABLE,
          requiredWhen: onFail("Give the failed check's severity"),
        },
        {
          key: "action",
          label: "Corrective Action Triggered",
          type: "text",
          requiredWhen: onFail("Say what should be done about it"),
        },
      ],
    },
    {
      key: "passedVisual",
      label:
        'Did the unit pass the visual inspection without any "High Severity" defects?',
      type: "select",
      options: yesNo,
      required: true,
      section: disposition,
    },
    {
      key: "ncrIssued",
      label: "If Failed, has a D9.5 NCR been issued to the shop floor?",
      type: "select",
      options: ncrAnswers,
      required: true,
      section: disposition,
    },
    {
      key: "qaSignature",
      label: "QA Officer Signature",
      type: "signature",
      signedBy: ["QA"],
      askedOnStart: true,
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
  ],
})
