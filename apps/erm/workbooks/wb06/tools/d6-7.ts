import { YES, yesNo } from "@/lib/revision-log"
import {
  DONE,
  PENDING,
  REVISION_TICKETS,
  cadTools,
  ticketStatuses,
} from "@/lib/revision-tickets"
import { SCOPE_ASSESSMENT } from "@/lib/scope-assessment"
import { defineTool } from "@imhogen/engine/tools/define-tool"

const metadata = "1.0 Ticket metadata"

const orders = "2.0 Revision work orders"

const closure = "3.0 Ticket closure verification"

// D6.7, Engineering Revision Tickets, Workbook 6 Tier 1, in the Client
// feedback folder, once per review round after that round's D6.6 locks. It
// starts on one Pending ticket per D6.6 change marked Execute Revision or
// Execute Scope Reduction, with its change and hours (server/review/
// revision-tickets.ts). The PM assigns each ticket, which tells its
// engineer in the app; the LD changes only the Status column. Once every
// ticket is Done and both 3.0 answers are Yes, the PM signs and submits,
// which locks D6.7. The client never sees it; nobody approves it.
export const d67 = defineTool({
  id: REVISION_TICKETS,
  name: "Engineering Revision Tickets",
  workbook: "wb06",
  tier: 1,
  locksOnSubmit: true,
  writers: ["PM"],
  columnWriters: { roles: ["LD"], field: "tickets", columns: ["status"] },
  submitNeeds: [
    {
      field: "pmSignature",
      message: "Sign as the Project Manager before submitting",
    },
  ],
  submitWhen: [
    {
      field: "tickets",
      column: "status",
      is: DONE,
      namesRows: true,
      message: "Every ticket must be Done",
    },
    {
      field: "allDone",
      is: YES,
      message: "Answer Yes once every engineer has marked their ticket Done",
    },
    {
      field: "filesSaved",
      is: YES,
      message:
        "Answer Yes once the updated native files are saved in the central project repository",
    },
  ],
  fields: [
    {
      key: "issuingPm",
      label: "Issuing PM",
      type: "text",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "dateIssued",
      label: "Date Issued",
      type: "date",
      systemFilled: true,
      systemNote: "The day the record was started",
      section: metadata,
    },
    {
      key: "assessmentPreview",
      label: "Reference Assessment",
      type: "pdfPreview",
      source: { tool: SCOPE_ASSESSMENT },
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
      key: "totalHours",
      label: "Total Allocated Hours",
      type: "number",
      systemFilled: true,
      section: metadata,
    },
    {
      key: "tickets",
      label: orders,
      type: "table",
      required: true,
      confirmRemove: true,
      rowName: { column: "ticketId", fallback: "Ticket" },
      columns: [
        {
          key: "ticketId",
          label: "Ticket ID",
          type: "text",
          numbered: { prefix: "REV-", digits: 2 },
        },
        {
          key: "change",
          label: "Source Change (From D6.6)",
          type: "longText",
          required: true,
          placeholders: ["e.g. Increase chamber volume"],
        },
        {
          key: "engineer",
          label: "Assigned Engineer",
          type: "select",
          required: true,
          options: [],
          optionsFromPeople: { from: "project", roles: ["LE", "AE", "LD"] },
          tellsPicked: true,
        },
        {
          key: "cadTool",
          label: "Required CAD Tool",
          type: "select",
          required: true,
          options: cadTools,
        },
        {
          key: "task",
          label: "Task Description",
          type: "longText",
          required: true,
          placeholders: [
            "e.g. Adjust sheet metal parameters to 115L capacity and update flat patterns.",
          ],
        },
        {
          key: "hours",
          label: "Allocated Hours",
          type: "number",
          required: true,
          placeholders: ["e.g. 24"],
        },
        {
          key: "status",
          label: "Status",
          type: "select",
          required: true,
          options: ticketStatuses,
          startsAs: PENDING,
        },
      ],
    },
    {
      key: "allDone",
      label: 'Have all assigned engineers marked their tickets as "Done"?',
      type: "select",
      required: true,
      options: yesNo,
      section: closure,
    },
    {
      key: "filesSaved",
      label:
        "Are the updated native files saved in the central project repository?",
      type: "select",
      required: true,
      options: yesNo,
      section: closure,
    },
    {
      key: "pmSignature",
      label: "Project Manager Signature",
      type: "signature",
      signedBy: ["PM"],
      section: closure,
    },
    {
      key: "signedDate",
      label: "Date",
      type: "date",
      systemFilled: true,
      systemNote: "Filled in when the Project Manager signs",
      section: closure,
    },
  ],
})
