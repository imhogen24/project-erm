import {
  CRITICAL,
  MAJOR,
  NCR,
  NO,
  REPAIR,
  REWORK,
  SCRAP,
  USE_AS_IS,
  YES,
  decisions,
  ncrSeverities,
  yesNo,
} from "@/lib/ncr"
import { VISUAL_INSPECTION } from "@/lib/visual-inspection"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 NCR metadata"

const defect = "2.0 Defect description"

const rootCause = "3.0 Preliminary root cause analysis"

const routing = "4.0 Routing & disposition decision"

const tagged = (severity: string) => ({
  field: "redTag",
  is: YES,
  when: { field: "severity", is: severity },
  message: `Apply the red "DO NOT USE" tag to a ${severity} part before submitting`,
})

const routed = (decision: string, is: string) => ({
  field: "routed",
  is,
  when: { field: "decision", is: decision },
  message:
    is === YES
      ? "A fix goes to the shop floor on a D9.6: answer Yes"
      : "Use as-is needs no rework order: answer No",
})

// D9.5, Non-Conformance Report, Workbook 9 on both tiers, one record per
// failed inspection line, raised by the app alone (`manyRecords.byApp`) as
// a D9.2, D9.3 or D9.4 run locks with it, numbered and filled from the line
// (server/quality/ncrs.ts). The QA Officer completes the defect and its
// severity, with the red tag on any CRITICAL or MAJOR part, and submits.
// The Lead Engineer gives the root cause and the decision, with "routed"
// in step with it, and signs, which locks it, or sends it back. USE AS-IS
// closes it as waived.
export const d95 = defineTool({
  id: NCR,
  name: "Non-Conformance Report",
  workbook: "wb09",
  tier: "both",
  signInTurn: { order: ["leSignature"], approves: "leSignature" },
  manyRecords: {
    noun: "NCR",
    field: "ncrNumber",
    byApp: true,
    listed: ["ncrNumber", "failedRef", "severity", "decision"],
  },
  submitWhen: [tagged(CRITICAL), tagged(MAJOR)],
  reviewFields: ["rootCause", "decision", "routed"],
  reviewWhen: [
    routed(REWORK, YES),
    routed(REPAIR, YES),
    routed(SCRAP, YES),
    routed(USE_AS_IS, NO),
  ],
  announcesOnLock: {
    notifies: ["PM"],
    message: "[ncrNumber] was decided: [decision]",
  },
  fields: [
    {
      key: "ncrNumber",
      label: "NCR Number",
      type: "text",
      systemFilled: true,
      issuedFrom: "ncr",
      section: metadata,
    },
    {
      key: "dateRaised",
      label: "Date Raised",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "raisedBy",
      label: "Raised By (QA Officer)",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["QA"] },
      section: metadata,
    },
    {
      key: "projectClient",
      label: "Project / Client Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "phase",
      label: "Phase of Discovery",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "failedRef",
      label: "Failed Test Ref",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "failedRun",
      label: "Failed Run",
      type: "pdfPreview",
      source: { tool: VISUAL_INSPECTION },
      section: metadata,
    },
    {
      key: "failedTool",
      label: "Failed Tool",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "failedCycle",
      label: "Failed Run Number",
      type: "number",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "failedLine",
      label: "Failed Line",
      type: "text",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "item",
      label: "Non-Conforming Item/Part",
      type: "text",
      required: true,
      section: defect,
    },
    {
      key: "description",
      label: "Description of Defect",
      type: "longText",
      required: true,
      section: defect,
    },
    {
      key: "severity",
      label: "Severity Level",
      type: "select",
      options: ncrSeverities,
      required: true,
      section: defect,
    },
    {
      key: "redTag",
      label: 'Red "DO NOT USE" Tag Applied?',
      type: "select",
      options: yesNo,
      required: true,
      section: defect,
    },
    {
      key: "rootCause",
      label: "Why did this failure occur?",
      type: "longText",
      required: true,
      section: rootCause,
    },
    {
      key: "decision",
      label: "Decision by Lead Engineer",
      type: "select",
      options: decisions,
      required: true,
      section: routing,
    },
    {
      key: "routed",
      label: "Has this been routed to the Shop Floor via a D9.6 Rework Order?",
      type: "select",
      options: yesNo,
      required: true,
      section: routing,
    },
    {
      key: "leSignature",
      label: "Lead Engineer Signature",
      type: "signature",
      signedBy: ["LE"],
      section: routing,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Lead Engineer signs",
      section: routing,
    },
  ],
})
