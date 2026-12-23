import { ACCEPTANCE_FORM } from "@/lib/acceptance-form"
import {
  DONE,
  PENDING,
  PHASE_CLOSURE,
  YES,
  closingTasks,
  taskStatuses,
  yesNo,
} from "@/lib/phase-closure"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Closure metadata"

const checklist = "2.0 Phase completion checklist"

const handover = "3.0 Fabrication handover directive"

const authorization = "4.0 Final authorization"

const whenSigned = "Filled in when the Project Manager signs"

// D6.11, Project Phase Closure Notice, Workbook 6 Tier 1, the last tool of
// the Client feedback folder. It opens once, after the D6.10 of the round
// the client accepted (the live round, @imhogen/engine/workflow/workflow). The PM
// (RA, writing through `extraWriters`) marks the closing tasks Done, sets
// the fabrication start and shop floor budget, answers Yes to the handover
// and the closure, signs and submits, which locks D6.11, closes Workbook 6
// and tells the project team. Nobody else approves it.
export const d611 = defineTool({
  id: PHASE_CLOSURE,
  name: "Project Phase Closure Notice",
  workbook: "wb06",
  tier: 1,
  locksOnSubmit: true,
  submitWhen: [
    {
      field: "tasks",
      column: "status",
      is: DONE,
      namesRows: true,
      message: "Mark every task Done before signing",
    },
    {
      field: "handedOver",
      is: YES,
      message: "Hand the build package to the Shop Floor Supervisor first",
    },
    {
      field: "phaseClosed",
      is: YES,
      message: "Answer Yes to close Phase 6 before signing",
    },
  ],
  announcesOnLock: {
    notifies: ["LE", "AE", "LD", "CR"],
    message: "Workbook 6 is closed and the project moves to fabrication",
  },
  fields: [
    {
      key: "projectManager",
      label: "Project Manager",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "closureDate",
      label: "Closure Date",
      type: "date",
      systemFilled: true,
      systemNote: whenSigned,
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
      key: "clientSignOff",
      label: "Client Sign-off Ref",
      type: "pdfPreview",
      source: { tool: ACCEPTANCE_FORM },
      section: metadata,
    },
    {
      key: "tasks",
      label: checklist,
      type: "table",
      required: true,
      fixedRows: closingTasks,
      rowName: { column: "task", fallback: "Task" },
      columns: [
        {
          key: "task",
          label: "Task / Action Item",
          type: "text",
          required: true,
        },
        { key: "assignee", label: "Assignee", type: "text", required: true },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          options: taskStatuses,
          startsAs: PENDING,
        },
      ],
    },
    {
      key: "fabricationStart",
      label: "Target Fabrication Start Date",
      type: "date",
      required: true,
      section: handover,
    },
    {
      key: "shopFloorBudget",
      label: "Allocated Shop Floor Budget (GHS)",
      type: "currency",
      required: true,
      section: handover,
    },
    {
      key: "handedOver",
      label:
        "Has the physical build package been handed over to the Shop Floor Supervisor?",
      type: "select",
      options: yesNo,
      required: true,
      section: handover,
    },
    {
      key: "phaseClosed",
      label:
        "Is Phase 6 officially closed, and is the project moving to Active Fabrication (Phase 7)?",
      type: "select",
      options: yesNo,
      required: true,
      section: authorization,
    },
    {
      key: "pmSignature",
      label: "Signature",
      type: "signature",
      signedBy: ["PM"],
      section: authorization,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: whenSigned,
      section: authorization,
    },
  ],
})
