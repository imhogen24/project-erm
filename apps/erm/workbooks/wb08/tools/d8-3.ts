import {
  NO,
  SAFETY_BRIEFING,
  YES,
  gearAnswers,
  yesNo,
} from "@/lib/safety-briefing"
import { TOOLING_CHECKLIST } from "@/lib/tooling-checklist"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Briefing metadata"

const attendance = "2.0 Attendance & PPE issuance record"

const verification = "3.0 Incident & compliance verification"

// One gear column: Yes, No or N/A, a No showing its row in red.
function gear(key: string, label: string) {
  return {
    key,
    label,
    type: "select" as const,
    required: true,
    options: gearAnswers,
    warnsOn: [NO],
    tones: { [YES]: "good" as const, [NO]: "bad" as const },
  }
}

// D8.3, Safety Briefing & PPE Log, Workbook 8 on both tiers, the second tool
// of each shift. The project holds one per shift, started only for a day
// whose D8.2 checklist is locked (its `manyRecords`). The Workshop
// Supervisor records the safety talk and each technician's task and gear,
// signs and submits. Each technician named in 2.0 then signs their own row,
// and the last row signed locks it (`locksWhenRowsSigned`): nobody approves
// it. The WS is told once it locks.
export const d83 = defineTool({
  id: SAFETY_BRIEFING,
  name: "Safety Briefing & PPE Log",
  workbook: "wb08",
  tier: "both",
  manyRecords: {
    noun: "Shift",
    field: "shiftDate",
    picked: "date",
    needsLocked: TOOLING_CHECKLIST,
    listed: ["shiftDate", "supervisor", "topic"],
  },
  locksWhenRowsSigned: "attendance",
  announcesOnLock: {
    notifies: ["WS"],
    message:
      "Every technician signed the safety briefing for the shift of [shiftDate].",
  },
  submitNeeds: [
    { field: "wsSignature", message: "Sign the log before submitting" },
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
      label: "Lead Supervisor / HSE Officer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["WS"] },
      section: metadata,
    },
    {
      key: "topic",
      label: "Briefing Topic / Primary Risk",
      type: "text",
      required: true,
      section: metadata,
    },
    {
      key: "attendance",
      label: attendance,
      type: "table",
      required: true,
      startsWithRow: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "technician",
          label: "Technician Name",
          type: "select",
          required: true,
          unique: true,
          options: [],
          optionsFromPeople: { from: "project", roles: ["T"] },
        },
        {
          key: "taskRole",
          label: "Assigned Task Role",
          type: "text",
          required: true,
        },
        gear("safetyGlasses", "Safety Glasses"),
        gear("weldingHelmet", "Welding Helmet"),
        gear("gloves", "Gloves"),
        gear("steelToeBoots", "Steel Toe Boots"),
        {
          key: "technicianSignature",
          label: "Technician Signature",
          type: "signature",
          signedByColumn: "technician",
        },
      ],
    },
    {
      key: "deniedEntry",
      label:
        "Were any technicians denied entry to the floor due to PPE non-compliance?",
      type: "select",
      options: yesNo,
      required: true,
      section: verification,
    },
    {
      key: "wsSignature",
      label: "Supervisor Signature",
      type: "signature",
      signedBy: ["WS"],
      section: verification,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Workshop Supervisor signs",
      section: verification,
    },
  ],
})
