import { NCR } from "@/lib/ncr"
import { REWORK_ORDER, YES, yesNo } from "@/lib/rework-order"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Rework metadata"

const instructions = "2.0 Rework instructions"

const execution = "3.0 Rework execution (completed by the shop floor)"

const trigger = "4.0 Re-inspection trigger"

// D9.6, Rework Action Order, Workbook 9 on both tiers, one record per D9.5
// NCR the Lead Engineer decides to rework, repair or scrap and rebuild,
// raised by the app alone (`manyRecords.byApp`) as that NCR locks
// (server/quality/rework.ts). The Workshop Supervisor, its only writer,
// gives the work, tools and time, then once it is done the day and the
// technician, signs off, answers 4.0 Yes and submits. The QA Officer signs
// that the red tag is off, which only they can; the Lead Engineer signs,
// which approves and locks it, or sends it back. The lock starts the next
// run of the inspection the line failed, unless one is already open.
export const d96 = defineTool({
  id: REWORK_ORDER,
  name: "Rework Action Order",
  workbook: "wb09",
  tier: "both",
  writers: ["WS"],
  signInTurn: {
    order: ["redTagRemoved", "leSignature"],
    approves: "leSignature",
  },
  manyRecords: {
    noun: "rework order",
    field: "ncrNumber",
    byApp: true,
    listed: ["ncrNumber", "supervisor", "completedOn"],
  },
  submitNeeds: [
    {
      field: "wsSignature",
      message: "Sign off as the Supervisor before submitting",
    },
  ],
  submitWhen: [
    {
      field: "readyForTesting",
      is: YES,
      message: "Answer Yes once the unit is ready to go back to testing",
    },
  ],
  fields: [
    {
      key: "ncrNumber",
      label: "Reference NCR Number",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "ncrReport",
      label: "Reference NCR",
      type: "pdfPreview",
      source: { tool: NCR },
      section: metadata,
    },
    {
      key: "ncrCycle",
      label: "Reference NCR Record",
      type: "number",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "supervisor",
      label: "Assigned Supervisor",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["WS"] },
      section: metadata,
    },
    {
      key: "issuedBy",
      label: "Issued By (Lead Eng)",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["LE"] },
      section: metadata,
    },
    {
      key: "dateIssued",
      label: "Date Issued",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "action",
      label: "Specific Corrective Action Required",
      type: "longText",
      required: true,
      section: instructions,
    },
    {
      key: "tools",
      label: "Required Tools/Materials",
      type: "text",
      required: true,
      section: instructions,
    },
    {
      key: "hours",
      label: "Allocated Rework Time (hours)",
      type: "number",
      positive: true,
      required: true,
      section: instructions,
    },
    {
      key: "completedOn",
      label: "Date Rework Completed",
      type: "date",
      required: true,
      section: execution,
    },
    {
      key: "technician",
      label: "Executing Technician",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["T"] },
      section: execution,
    },
    {
      key: "wsSignature",
      label: "Supervisor Sign-off",
      type: "signature",
      signedBy: ["WS"],
      section: execution,
    },
    {
      key: "redTagRemoved",
      label: "Red Tag Removed? (QA)",
      type: "signature",
      signedBy: ["QA"],
      section: execution,
    },
    {
      key: "readyForTesting",
      label: "Is the unit ready to return to Phase 9 QA Testing?",
      type: "select",
      options: yesNo,
      required: true,
      section: trigger,
    },
    {
      key: "leSignature",
      label: "Lead Engineer Approval",
      type: "signature",
      signedBy: ["LE"],
      section: trigger,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Lead Engineer signs",
      section: trigger,
    },
  ],
})
