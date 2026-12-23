import {
  FAIL,
  TOOLING_CHECKLIST,
  YES,
  checkStatuses,
  yesNo,
} from "@/lib/tooling-checklist"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Setup metadata"

const verification = "2.0 Machinery & tooling verification"

const authorization = "3.0 Setup authorization"

// D8.2, Tooling & Setup Checklist, Workbook 8 on both tiers, its first tool.
// It opens with the workbook once D7.7 locks. The project holds one per
// shift: the Workshop Supervisor presses New Shift, picks the shift's date
// (its `manyRecords`, one record per date) and checks the shop floor's
// machines and tools. 2.0 starts on the sheet's five checks
// (server/fabrication/tooling-checklist.ts), which the WS can change,
// remove or add to; a Fail needs the corrective action taken. The WS
// answers 3.0 Yes, signs and submits, which locks it. Nobody approves it.
export const d82 = defineTool({
  id: TOOLING_CHECKLIST,
  name: "Tooling & Setup Checklist",
  workbook: "wb08",
  tier: "both",
  locksOnSubmit: true,
  manyRecords: {
    noun: "Shift",
    field: "shiftDate",
    picked: "date",
    listed: ["shiftDate", "supervisor", "cellArea"],
  },
  submitNeeds: [
    { field: "wsSignature", message: "Sign the checklist before submitting" },
  ],
  submitWhen: [
    {
      field: "authorized",
      is: YES,
      message: "Answer Yes once the equipment is verified for the shift",
    },
  ],
  fields: [
    {
      key: "shiftDate",
      label: "Shift",
      type: "date",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "supervisor",
      label: "Executing Supervisor",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["WS"] },
      section: metadata,
    },
    {
      key: "cellArea",
      label: "Project / Cell Area",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "checks",
      label: verification,
      type: "table",
      required: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "category",
          label: "Equipment Category",
          type: "text",
          required: true,
        },
        {
          key: "check",
          label: "Specific Check Required",
          type: "text",
          required: true,
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          options: checkStatuses,
        },
        {
          key: "correctiveAction",
          label: "Corrective Action Taken",
          type: "text",
          requiredWhen: {
            column: "status",
            is: FAIL,
            message: "Say what was done to fix it",
          },
        },
        {
          key: "checkedBy",
          label: "Checked By",
          type: "text",
          systemFilled: true,
          loggedBy: "initials",
        },
      ],
    },
    {
      key: "authorized",
      label:
        "Is the shop floor equipment fully verified and authorized for the active shift?",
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
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Workshop Supervisor signs",
      section: authorization,
    },
  ],
})
