import {
  FAIL,
  LOAD_FUNCTION_TEST,
  PASS,
  ncrAnswers,
  passOrFail,
  yesNo,
} from "@/lib/load-function-test"
import { T3_QUOTE } from "@/lib/project-brief"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Testing metadata"

const functional = "2.0 Functional actuation test (moving parts)"

const load = "3.0 Load & deflection test"

const disposition = "4.0 Test disposition"

const status = {
  key: "status",
  label: "Status",
  type: "select" as const,
  options: passOrFail,
  tones: { [PASS]: "good" as const, [FAIL]: "bad" as const },
  required: true,
}

// D9.4, Load & Function Test Report, Workbook 9 on both tiers, run after
// run (`manyRecords.runs`). The app starts Run 1 once D9.3's first run
// locks, and each later run after rework, on the last run's lines. The QA
// Officer, as test engineer, logs each moving part and each load test
// against what is expected and marks it PASS or FAIL; a load line that
// bent more than its maximum cannot pass, and 4.0 must agree with the
// lines (server/quality/load-function-test.ts). The QA signs and submits,
// and the Lead Engineer approves, which locks the run as Passed or Failed,
// or sends it back.
export const d94 = defineTool({
  id: LOAD_FUNCTION_TEST,
  name: "Load & Function Test Report",
  workbook: "wb09",
  tier: "both",
  signInTurn: { order: ["leSignature"], approves: "leSignature" },
  manyRecords: {
    noun: "Run",
    field: "run",
    runs: {
      failsWhen: [
        { field: "functionalTests", column: "status", is: FAIL },
        { field: "loadTests", column: "status", is: FAIL },
      ],
    },
    listed: ["run", "testDate", "testEngineer"],
  },
  submitNeeds: [
    {
      field: "testSignature",
      message: "Sign as the test engineer before submitting",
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
      key: "testEngineer",
      label: "Lead QA / Test Engineer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["QA"] },
      section: metadata,
    },
    {
      key: "prSet",
      label: "Reference Pr-Set",
      type: "pdfPreview",
      source: { tool: "P1.6", tier3: T3_QUOTE },
      section: metadata,
    },
    {
      key: "testDate",
      label: "Date of Test",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "environment",
      label: "Test Environment",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "functionalTests",
      label: functional,
      type: "table",
      required: true,
      columns: [
        {
          key: "mechanism",
          label: "Mechanism Tested",
          type: "text",
          required: true,
        },
        {
          key: "expected",
          label: "Expected Operation",
          type: "text",
          required: true,
        },
        {
          key: "observation",
          label: "Actual Observation",
          type: "text",
          required: true,
        },
        status,
        {
          key: "notes",
          label: "Notes",
          type: "text",
          requiredWhen: {
            column: "status",
            is: FAIL,
            message: "Say what failed",
          },
        },
      ],
    },
    {
      key: "loadTests",
      label: load,
      type: "table",
      required: true,
      columns: [
        {
          key: "component",
          label: "Component Under Load",
          type: "text",
          required: true,
        },
        {
          key: "appliedLoad",
          label: "Applied Test Load (kg/kN)",
          type: "text",
          required: true,
        },
        {
          key: "maxDeflection",
          label: "Max Allowable Deflection (mm)",
          type: "number",
          required: true,
        },
        {
          key: "actualDeflection",
          label: "Actual Measured Deflection (mm)",
          type: "number",
          required: true,
        },
        status,
      ],
    },
    {
      key: "passedAll",
      label: "Did the unit pass all functional and load parameters?",
      type: "select",
      options: yesNo,
      required: true,
      section: disposition,
    },
    {
      key: "ncrTagged",
      label:
        'If FAIL, has a D9.5 NCR been issued and a "DO NOT USE" tag applied?',
      type: "select",
      options: ncrAnswers,
      required: true,
      section: disposition,
    },
    {
      key: "testSignature",
      label: "Test Engineer Signature",
      type: "signature",
      signedBy: ["QA"],
      section: disposition,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the test engineer signs",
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
