import {
  APPROVED,
  PENDING,
  TECHNICAL_AUTHORING,
  YES,
  sectionStatuses,
  staffRoles,
  yesNo,
} from "@/lib/technical-authoring"
import { defineTool } from "@/server/tools/define-tool"
import type { Column } from "@/lib/tool-definition"

const metadata = "1.0 Authoring metadata"

const approval = "4.0 Authoring approval"

const staff = { from: "staff", roles: staffRoles } as const

// The columns both checklists share.
const checklist: Column[] = [
  { key: "sn", label: "SN", type: "text" },
  {
    key: "section",
    label: "Required Manual Section",
    type: "text",
    required: true,
  },
  {
    key: "expert",
    label: "Source Expert / Engineer",
    type: "select",
    required: true,
    options: [],
    optionsFromPeople: staff,
  },
  {
    key: "status",
    label: "Status",
    type: "select",
    options: sectionStatuses,
    startsAs: PENDING,
    required: true,
  },
  { key: "notes", label: "Reviewer Notes", type: "text" },
]

// D10.2, Technical Authoring Tracker, Workbook 10 on both tiers. It opens
// when D10.1 locks. The Lead Engineer names who supplies each section of
// the user manual and the maintenance guide and moves it from Pending to
// Drafted to Approved; with every section Approved they confirm both
// manuals are complete and submit. The Head of Engineering signs, which
// approves and locks it and tells the AE and CR that D10.3 is next.
export const d102 = defineTool({
  id: TECHNICAL_AUTHORING,
  name: "Technical Authoring Tracker",
  workbook: "wb10",
  tier: "both",
  signInTurn: { order: ["heSignature"], approves: "heSignature" },
  submitWhen: [
    {
      field: "userManual",
      column: "status",
      is: APPROVED,
      namesRows: true,
      message: "Every user manual section must be Approved",
    },
    {
      field: "maintenanceGuide",
      column: "status",
      is: APPROVED,
      namesRows: true,
      message: "Every maintenance guide section must be Approved",
    },
    {
      field: "complete",
      is: YES,
      message: "Answer Yes once both manuals are complete",
    },
  ],
  announcesOnLock: {
    notifies: ["AE", "CR"],
    message: "The Head of Engineering approved the manuals: D10.3 is next",
  },
  fields: [
    {
      key: "writer",
      label: "Assigned Technical Writer",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: staff,
      section: metadata,
    },
    {
      key: "projectName",
      label: "Project / Machine Name",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "startDate",
      label: "Drafting Start Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "targetDate",
      label: "Target Completion Date",
      type: "date",
      required: true,
      section: metadata,
    },
    {
      key: "userManual",
      label: "2.0 User manual drafting checklist",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: ["2.1", "2.2", "2.3", "2.4"].map((sn) => ({ sn })),
      rowName: { column: "sn", fallback: "Section" },
      columns: checklist,
    },
    {
      key: "maintenanceGuide",
      label: "3.0 Maintenance guide drafting checklist",
      type: "table",
      required: true,
      onlyFixedRows: true,
      fixedRows: ["3.1", "3.2", "3.3"].map((sn) => ({ sn })),
      rowName: { column: "sn", fallback: "Section" },
      columns: checklist,
    },
    {
      key: "complete",
      label:
        "Are both manuals fully drafted, technically accurate, and formatted to IMHO GEN standards?",
      type: "select",
      options: yesNo,
      required: true,
      section: approval,
    },
    {
      key: "heSignature",
      label: "Head of Engineering Signature",
      type: "signature",
      signedBy: ["HE"],
      section: approval,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Head of Engineering signs",
      section: approval,
    },
  ],
})
