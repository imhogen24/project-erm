import {
  DONE,
  PROJECT_CLOSURE,
  closureChecklist,
  closureStatuses,
  yesNo,
} from "@/lib/project-ledger-closure"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Closure metadata"

const maintenance = "3.0 Maintenance contract opportunity"

const lockSection = "4.0 Absolute project lock"

const staffRoles = [
  "OM",
  "PM",
  "LE",
  "AE",
  "LD",
  "FO",
  "CA",
  "HE",
  "PO",
  "IO",
  "WS",
  "T",
  "QA",
  "LFE",
  "LO",
  "CR",
  "IT/Admin",
  "MKT",
] as const

// D12.5, Project Ledger Closure & Archival Record (Workbook 12, both tiers):
// opens when D12.4 locks. The Finance Officer confirms every department's
// sign-off and the maintenance contract decision, and submits. The Project
// Manager signs to lock it and close the project for good.
export const projectLedgerClosure = defineTool({
  id: PROJECT_CLOSURE,
  name: "Project Ledger Closure & Archival Record",
  workbook: "wb12",
  tier: "both",
  signInTurn: { order: ["pmSignature"], approves: "pmSignature" },
  submitWhen: [
    {
      field: "checklist",
      column: "status",
      is: DONE,
      namesRows: true,
      message: "Every clearance line must be marked Done before submitting",
    },
  ],
  announcesOnLock: [
    {
      notifies: ["Client"],
      message: "This project is closed.",
    },
    {
      notifies: [
        "OM",
        "PM",
        "LE",
        "AE",
        "LD",
        "FO",
        "CA",
        "HE",
        "PO",
        "IO",
        "WS",
        "T",
        "QA",
        "LFE",
        "LO",
        "CR",
        "IT/Admin",
        "MKT",
      ],
      message: "This project is closed.",
    },
  ],
  fields: [
    {
      key: "projectManager",
      label: "Project Manager",
      type: "select",
      required: true,
      options: [],
      optionsFromPeople: { from: "staff", roles: ["PM"] },
      section: metadata,
    },
    {
      key: "closureDate",
      label: "Closure Date",
      type: "date",
      required: true,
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
      key: "finalAuditRef",
      label: "Final Audit Ref",
      type: "pdfPreview",
      source: { tool: "D12.4" },
      section: metadata,
    },
    {
      key: "checklist",
      label: "2.0 Cross-departmental clearance checklist",
      type: "table",
      required: true,
      fixedRows: closureChecklist.map(({ department, requiredAction }) => ({
        department,
        requiredAction,
      })),
      onlyFixedRows: true,
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: "2" },
        {
          key: "department",
          label: "Department",
          type: "text",
          required: true,
        },
        {
          key: "requiredAction",
          label: "Required Action for Closure",
          type: "text",
          required: true,
        },
        {
          key: "verifiedBy",
          label: "Verified By (Name)",
          type: "select",
          required: true,
          options: [],
          optionsFromPeople: { from: "staff", roles: [...staffRoles] },
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          options: closureStatuses,
        },
      ],
    },
    {
      key: "maintenanceOptIn",
      label:
        "Did the client opt-in to a paid Preventative Maintenance Contract?",
      type: "select",
      required: true,
      options: yesNo,
      section: maintenance,
    },
    {
      key: "crmContractRef",
      label: "CRM Contract Reference",
      type: "pdfPreview",
      source: {
        file: "maintenance-contract.pdf",
        title: "Preventative Maintenance Contract",
      },
      section: maintenance,
    },
    {
      key: "maintenanceReminderDate",
      label: "Reminder to pitch the maintenance package in 6 months",
      type: "date",
      section: maintenance,
    },
    {
      key: "declaration",
      label: "Declaration",
      type: "text",
      systemFilled: true,
      section: lockSection,
    },
    {
      key: "pmSignature",
      label: "Head of Operations Signature",
      type: "signature",
      signedBy: ["PM"],
      section: lockSection,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Project Manager signs",
      section: lockSection,
    },
  ],
})
