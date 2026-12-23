import {
  COMPLETION_NOTICE,
  DONE,
  PENDING,
  YES,
  pendingOrDone,
  qaChecks,
  supervisorChecks,
  yesNo,
} from "@/lib/completion-notice"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Closure metadata"

const verification = "2.0 Final visual & administrative verification"

const handover = "3.0 Handover directive"

const authorization = "4.0 Final authorization"

const checkColumns = [
  {
    key: "task",
    label: "Task / Action Item",
    type: "text" as const,
    required: true,
  },
  { key: "assignee", label: "Assignee", type: "text" as const },
  {
    key: "status",
    label: "Status",
    type: "select" as const,
    options: pendingOrDone,
    startsAs: PENDING,
    tones: { [DONE]: "good" as const },
    required: true,
  },
]

// D8.6, Fabrication Completion Notice, Workbook 8 on both tiers, one per
// project and the workbook's last tool. The Workshop Supervisor marks their
// three 2.0 rows Done, says where the machine is and when testing starts,
// answers 4.0 Yes, signs and submits. Submit is refused while the travelers
// row is Done and a D8.4 is not approved, or the testing start is before
// today. The QA Officer then marks the rework row, their own 2.0 table
// (UI_CONTEXT's two people's cells of one sheet table), Done and signs,
// refused while any batch's latest locked D8.5 holds it; the Lead Engineer
// signs as Head of Operations, which approves and locks it
// (server/fabrication/completion.ts). The lock tells the PM and the WS
// that fabrication is complete; the Client reads it, as client notices are
// their own (server/notifications/raise.ts).
export const d86 = defineTool({
  id: COMPLETION_NOTICE,
  name: "Fabrication Completion Notice",
  workbook: "wb08",
  tier: "both",
  signInTurn: {
    order: ["qaSignature", "leSignature"],
    approves: "leSignature",
    reviewedBy: "qaSignature",
  },
  reviewFields: ["qaChecks"],
  reviewWhen: [
    {
      field: "qaChecks",
      column: "status",
      is: DONE,
      message: "Mark the rework item Done before signing",
    },
  ],
  submitNeeds: [
    {
      field: "wsSignature",
      message: "Sign as the Supervisor before submitting",
    },
  ],
  submitWhen: [
    {
      field: "supervisorChecks",
      column: "status",
      is: DONE,
      message: "Mark every item Done before submitting",
    },
    {
      field: "closed",
      is: YES,
      message: "Answer Yes once the machine is handed over for testing",
    },
  ],
  announcesOnLock: {
    notifies: ["PM", "WS"],
    message:
      "Fabrication is complete. The machine is at [machineLocation], and testing is set to start on [targetDate].",
  },
  fields: [
    {
      key: "supervisor",
      label: "Shop Floor Supervisor",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "projectName",
      label: "Project Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "supervisorChecks",
      label: `${verification}: Supervisor`,
      type: "table",
      required: true,
      fixedRows: supervisorChecks,
      onlyFixedRows: true,
      columns: checkColumns,
    },
    {
      key: "qaChecks",
      label: `${verification}: QA Officer`,
      type: "table",
      required: true,
      fixedRows: qaChecks,
      onlyFixedRows: true,
      columns: checkColumns,
    },
    {
      key: "machineLocation",
      label: "Physical Location of Finished Machine",
      type: "text",
      required: true,
      section: handover,
    },
    {
      key: "targetDate",
      label: "Target Testing Start Date",
      type: "date",
      required: true,
      section: handover,
    },
    {
      key: "closed",
      label:
        "Is Phase 8 officially closed, and is the physical unit handed over for Phase 9 Testing?",
      type: "select",
      options: yesNo,
      required: true,
      section: authorization,
    },
    {
      key: "wsSignature",
      label: "Supervisor Signature",
      type: "signature",
      signedBy: ["WS"],
      section: authorization,
    },
    {
      key: "qaSignature",
      label: "QA Officer Signature",
      type: "signature",
      signedBy: ["QA"],
      section: authorization,
    },
    {
      key: "leSignature",
      label: "Head of Operations Signature",
      type: "signature",
      signedBy: ["LE"],
      section: authorization,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Lead Engineer signs",
      section: authorization,
    },
  ],
})
